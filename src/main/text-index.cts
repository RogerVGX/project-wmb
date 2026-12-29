import type { DatabaseSync } from 'node:sqlite';
import type { SearchOptions, SearchResult } from '../shared/contracts.cjs';

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const fold = (text: string) => text.normalize('NFC').toLowerCase();
const word = /[\p{L}\p{M}\p{N}]/u;

function literal(text: string, phrase: string, whole: boolean) {
  for (let i = text.indexOf(phrase); i >= 0; i = text.indexOf(phrase, i + 1)) {
    if (!whole || (!word.test(text[i-1] ?? '') && !word.test(text[i+phrase.length] ?? ''))) return true;
  }
  return false;
}

export type Book = { sermonId: string; language: string; title: string; revision: string };
export type Pages = Map<string, Buffer>;

// A page belongs to one translation revision. Keep it packed on disk and in RAM
// so startup doesn't have to reconstruct a JS object per paragraph.
function pack(rows: {position:number; text:string}[]) {
  const texts = rows.map(row => plain(row.text));
  const bytes = texts.reduce((size, text) => size + 8 + Buffer.byteLength(text), 0);
  const page = Buffer.allocUnsafe(bytes);
  let offset = 0;
  texts.forEach((text,i) => {
    page.writeUInt32LE(rows[i].position, offset);
    const size = page.write(text, offset + 8);
    page.writeUInt32LE(size, offset + 4);
    offset += 8 + size;
  });
  return page;
}

export class TextIndex {
  readonly books: Book[];
  readonly pages: Pages = new Map();
  private paragraphs;
  private original;

  constructor(db: DatabaseSync, previous?: Pages) {
    this.books = db.prepare(`SELECT t.sermon_id AS sermonId, t.language, t.title, r.revision
      FROM translations t JOIN search_revisions r USING(sermon_id,language)
      ORDER BY t.title,t.sermon_id,t.language`).all() as Book[];
    this.paragraphs = db.prepare('SELECT position,text FROM paragraphs WHERE sermon_id=? AND language=? ORDER BY position');
    this.original = db.prepare('SELECT text FROM paragraphs WHERE sermon_id=? AND language=? AND position=?');
    for (const book of this.books) {
      const cached = previous?.get(book.revision);
      if (cached) this.pages.set(book.revision,cached);
    }
  }

  private page(book: Book) {
    let page = this.pages.get(book.revision);
    if (!page) {
      page = pack(this.paragraphs.all(book.sermonId,book.language) as {position:number; text:string}[]);
      this.pages.set(book.revision,page);
    }
    return page;
  }

  *warm() {
    for (const book of this.books) {
      if (this.pages.has(book.revision)) continue;
      this.page(book);
      yield;
    }
  }

  search(query: string, {exact, whole, match}: SearchOptions): SearchResult[] {
    const phrase = fold(query.trim());
    const terms = exact ? [phrase] : query.match(/[\p{L}\p{N}]+/gu) ?? [];
    if (!phrase || !terms.length) return [];
    const needles = terms.map(term => Buffer.from(plain(term)));
    const matches = (bytes: Buffer) => needles.length === 1 ? bytes.includes(needles[0])
      : match === 'any' ? needles.some(n => bytes.includes(n)) : needles.every(n => bytes.includes(n));
    const results: SearchResult[] = [];
    for (const book of this.books) {
      const page = this.page(book);
      if (!matches(page)) continue;
      const {sermonId,language,title} = book;
      for (let offset = 0; offset < page.length;) {
        const position = page.readUInt32LE(offset);
        const end = offset + 8 + page.readUInt32LE(offset+4);
        const candidate = page.subarray(offset+8,end);
        offset = end;
        if (!matches(candidate)) continue;
        const source = this.original.get(sermonId, language, position);
        if (!source) continue;
        const text = String(source.text);
        if (exact && !literal(fold(text),phrase,whole)) continue;
        results.push({sermonId,language,title,position,text});
        if (results.length === 100) return results;
      }
    }
    return results;
  }
}
