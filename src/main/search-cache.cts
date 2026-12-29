import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { Pages, TextIndex } from './text-index.cjs';

const format = 1;
const maxBytes = 512 * 1024 * 1024;
const digestSize = 32;
const checksum = (data: Buffer | string) => createHash('sha256').update(data).digest();

type Metadata = {
  format: number; schema: number; sermons: number; paragraphs: number; signature: string;
};
type Snapshot = { meta: Metadata; pages: Pages };

export function cachePath(database: string) {
  // Only persist beside a profile database, never inside the source tree.
  const location = relative(resolve(__dirname,'../..'), database);
  if (!isAbsolute(database) || !(isAbsolute(location) || location.startsWith('..'+sep))) return;
  return database + '.search-cache';
}

export function metadata(db: DatabaseSync, index: TextIndex): Metadata {
  const counts = db.prepare(`SELECT (SELECT count(*) FROM sermons) sermons,
    (SELECT count(*) FROM paragraphs) paragraphs`).get()!;
  return {
    format, schema: Number(db.prepare('PRAGMA user_version').get()!.user_version),
    sermons: Number(counts.sermons), paragraphs: Number(counts.paragraphs),
    signature: checksum(JSON.stringify(index.books)).toString('hex')
  };
}

export function current(snapshot: Snapshot | undefined, meta: Metadata, index: TextIndex) {
  const saved = snapshot?.meta;
  return saved?.format === meta.format && saved.schema === meta.schema &&
    saved.sermons === meta.sermons && saved.paragraphs === meta.paragraphs &&
    saved.signature === meta.signature && index.pages.size === index.books.length;
}

// SHA-256 over the JSON header (one line) and all packed pages. Validate the
// complete file before making even one page available for reuse.
export function readCache(path: string | undefined): Snapshot | undefined {
  if (!path) return;
  try {
    const info = statSync(path);
    if (!info.isFile() || info.size > maxBytes || info.size <= digestSize) return;
    const file = readFileSync(path);
    if (!checksum(file.subarray(digestSize)).equals(file.subarray(0,digestSize))) return;
    const boundary = file.indexOf(10,digestSize);
    if (boundary < 0) return;
    const {meta, directory} = JSON.parse(file.toString('utf8',digestSize,boundary));
    if (meta.format !== format || !Array.isArray(directory)) return;
    const pages: Pages = new Map();
    let offset = boundary + 1, paragraphs = 0;
    for (const [revision,size] of directory) {
      if (typeof revision !== 'string' || pages.has(revision) || !Number.isSafeInteger(size) ||
          size < 0 || offset + size > file.length) return;
      const page = file.subarray(offset,offset+size);
      for (let p = 0; p < size;) {
        if (size-p < 8) return;
        p += 8 + page.readUInt32LE(p+4);
        if (p > size) return;
        paragraphs++;
      }
      pages.set(revision,page);
      offset += size;
    }
    if (offset !== file.length || paragraphs !== meta.paragraphs) return;
    return {meta,pages};
  } catch {
    return;
  }
}

export function saveCache(path: string | undefined, meta: Metadata, pages: Pages) {
  if (!path) return;
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    const directory = Array.from(pages, ([key,page]) => [key,page.length]);
    const header = Buffer.from(JSON.stringify({meta,directory}) + '\n');
    const size = Array.from(pages.values()).reduce((n,page)=>n+page.length,digestSize+header.length);
    if (size > maxBytes) return;
    const data = Buffer.concat([Buffer.alloc(digestSize),header,...pages.values()]);
    checksum(data.subarray(digestSize)).copy(data);
    writeFileSync(temp,data,{flag:'wx',mode:0o600,flush:true});
    // Only the search worker writes here. Windows can briefly lock the old file
    // while a reader has it open. Keep the fully written temp file for retries.
    for (let attempt = 0; ; attempt++) {
      try {
        renameSync(temp,path);
        break;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (process.platform !== 'win32' || attempt >= 3 ||
            (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw error;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * 2 ** attempt);
      }
    }
  } catch {
    // Missing permissions, a full disk or a locked file must not disable search.
    try { unlinkSync(temp); } catch { /* no temporary file */ }
  }
}
