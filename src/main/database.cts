import { TextIndex } from './text-index.cjs';
import { installSearchRevisions } from './search-revisions.cjs';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import type { SearchOptions, SermonSummary, Paragraph, SearchResult, Selection, Slide } from '../shared/contracts.cjs';

export function openDatabase(path: string) {
  const db = new DatabaseSync(path);
  db.function('wmb_fold', { deterministic: true }, text => String(text).normalize('NFC').toLowerCase());
  db.function('wmb_plain', { deterministic: true }, text => String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
  const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (version.user_version > 3) { db.close(); throw new Error('La base de datos pertenece a una version mas reciente.'); }
  db.exec(`PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 1500;
    CREATE TABLE IF NOT EXISTS sermons (id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS translations (sermon_id TEXT NOT NULL REFERENCES sermons(id) ON DELETE CASCADE, language TEXT NOT NULL, title TEXT NOT NULL, PRIMARY KEY (sermon_id, language));
    CREATE TABLE IF NOT EXISTS paragraphs (id INTEGER PRIMARY KEY, sermon_id TEXT NOT NULL, language TEXT NOT NULL, position INTEGER NOT NULL CHECK(position >= 0), text TEXT NOT NULL, UNIQUE(sermon_id, language, position), FOREIGN KEY(sermon_id, language) REFERENCES translations(sermon_id, language) ON DELETE CASCADE);
    CREATE VIRTUAL TABLE IF NOT EXISTS paragraph_fts USING fts5(text, content='paragraphs', content_rowid='id', tokenize='unicode61 remove_diacritics 2');
    CREATE TRIGGER IF NOT EXISTS paragraphs_ai AFTER INSERT ON paragraphs BEGIN INSERT INTO paragraph_fts(rowid,text) VALUES(new.id,new.text); END;
    CREATE TRIGGER IF NOT EXISTS paragraphs_ad AFTER DELETE ON paragraphs BEGIN INSERT INTO paragraph_fts(paragraph_fts,rowid,text) VALUES('delete',old.id,old.text); END;
    CREATE TRIGGER IF NOT EXISTS paragraphs_au AFTER UPDATE ON paragraphs BEGIN INSERT INTO paragraph_fts(paragraph_fts,rowid,text) VALUES('delete',old.id,old.text); INSERT INTO paragraph_fts(rowid,text) VALUES(new.id,new.text); END;
    CREATE TABLE IF NOT EXISTS bookmarks (sermon_id TEXT NOT NULL, language TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY (sermon_id, language, position));
    CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, sermon_id TEXT NOT NULL, language TEXT NOT NULL, position INTEGER NOT NULL, viewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    PRAGMA user_version = 3;`);
  installSearchRevisions(db);
  return db;
}
export type Database = ReturnType<typeof openDatabase>;
export function importJson(db: Database, path: string, language = 'es'): SermonSummary {
  const data: unknown = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  if (!data || typeof data !== 'object') throw new Error('El JSON debe ser un objeto.');
  const item = data as Record<string, unknown>;
  if (typeof item.id !== 'string' || !item.id.trim() || typeof item.titulo !== 'string' || !item.titulo.trim() || !Array.isArray(item.parrafos) || !item.parrafos.every(p => typeof p === 'string')) throw new Error('Se requieren id, titulo y parrafos (lista de textos).');
  const id = item.id.trim(); const title = item.titulo.trim(); const paragraphs = item.parrafos as string[];
  if (!paragraphs.some(text => text.trim())) throw new Error('El sermón no contiene texto.');
  db.exec('BEGIN');
  try {
    db.prepare('INSERT OR IGNORE INTO sermons(id) VALUES (?)').run(id);
    db.prepare('DELETE FROM translations WHERE sermon_id = ? AND language = ?').run(id, language);
    db.prepare('INSERT INTO translations(sermon_id,language,title) VALUES(?,?,?)').run(id, language, title);
    const insert = db.prepare('INSERT INTO paragraphs(sermon_id,language,position,text) VALUES(?,?,?,?)');
    paragraphs.forEach((text, position) => insert.run(id, language, position, text));
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  return { id, title, language, paragraphs: paragraphs.length };
}
export function listSermons(db: Database): SermonSummary[] {
 return db.prepare('SELECT t.sermon_id AS id,t.title,t.language,count(p.id) AS paragraphs FROM translations t LEFT JOIN paragraphs p ON p.sermon_id=t.sermon_id AND p.language=t.language GROUP BY t.sermon_id,t.language ORDER BY t.title').all() as SermonSummary[];
}
export function getParagraphs(db: Database, id: string, language: string): Paragraph[] {
 return db.prepare('SELECT position,text FROM paragraphs WHERE sermon_id=? AND language=? ORDER BY position').all(id,language) as Paragraph[];
}
export function search(db: Database, query: string, options: boolean | SearchOptions = false, index?: TextIndex): SearchResult[] {
 const { exact, whole, match }: SearchOptions = typeof options === 'boolean'
   ? { exact: options, whole: !options, match: 'all' } : options;
 if (exact || !whole) return (index ?? new TextIndex(db)).search(query, {exact, whole, match});
 const terms = query.match(/[\p{L}\p{N}]+/gu);
 if (!terms?.length) return [];
 const operator = match === 'any' ? ' OR ' : ' AND ';
 const expression = terms.map(term => `"${term}"`).join(operator);
 return db.prepare('SELECT p.sermon_id AS sermonId,t.title,p.language,p.position,p.text FROM paragraph_fts f JOIN paragraphs p ON p.id=f.rowid JOIN translations t ON t.sermon_id=p.sermon_id AND t.language=p.language WHERE paragraph_fts MATCH ? ORDER BY rank LIMIT 100').all(expression) as SearchResult[];
}
export function getSlide(db: Database, s: Selection): Slide | null {
 return (db.prepare('SELECT p.sermon_id AS sermonId,p.language,p.position,p.text,t.title FROM paragraphs p JOIN translations t ON t.sermon_id=p.sermon_id AND t.language=p.language WHERE p.sermon_id=? AND p.language=? AND p.position=?').get(s.sermonId,s.language,s.position) as Slide | undefined) ?? null;
}
export function toggleBookmark(db: Database, s: Selection): void {
 if (!getSlide(db, s)) throw new Error('Paragraph not found');
 const deleted = db.prepare('DELETE FROM bookmarks WHERE sermon_id=? AND language=? AND position=?').run(s.sermonId,s.language,s.position);
 if (!deleted.changes) db.prepare('INSERT INTO bookmarks VALUES (?,?,?)').run(s.sermonId,s.language,s.position);
}
export function recordHistory(db: Database, s: Selection): void {
 db.prepare('INSERT INTO history(sermon_id,language,position) VALUES (?,?,?)').run(s.sermonId,s.language,s.position);
 db.exec('DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY id DESC LIMIT 200)');
}
export function activity(db: Database, kind: 'bookmarks' | 'history'): Slide[] {
 const table = kind === 'bookmarks' ? 'bookmarks' : 'history';
 const order = kind === 'bookmarks' ? 't.title,p.position' : 'a.id DESC';
 return db.prepare(`SELECT p.sermon_id AS sermonId,p.language,p.position,p.text,t.title FROM ${table} a JOIN paragraphs p ON p.sermon_id=a.sermon_id AND p.language=a.language AND p.position=a.position JOIN translations t ON t.sermon_id=p.sermon_id AND t.language=p.language ORDER BY ${order}`).all() as Slide[];
}
