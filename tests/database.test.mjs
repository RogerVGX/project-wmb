import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
const require = createRequire(import.meta.url);
const { openDatabase, importJson, getParagraphs, search, getSlide, toggleBookmark, recordHistory, activity } = require('../dist-electron/main/database.cjs');
test('imports the provided legacy JSON and indexes it, including reimports', () => {
 const db = openDatabase(':memory:');
 const file = resolve('fixtures', 'sermon.json');
 const sermon = importJson(db, file);
 assert.ok(sermon.paragraphs > 0);
 assert.equal(getParagraphs(db, sermon.id, 'es').length, sermon.paragraphs);
 assert.ok(search(db, 'Dios').length > 0);
 importJson(db, file);
 assert.equal(getParagraphs(db, sermon.id, 'es').length, sermon.paragraphs);
 assert.ok(search(db, 'Dios').length > 0);
 db.close();
});

test('migrates version 1 and persists activity across reimports and reopen', () => {
 const dir = mkdtempSync(resolve(tmpdir(), 'wmb-test-'));
 const path = resolve(dir, 'test.sqlite');
 try {
   const legacy = new DatabaseSync(path);
   legacy.exec('PRAGMA user_version = 1');
   legacy.close();
   let db = openDatabase(path);
   assert.equal(db.prepare('PRAGMA user_version').get().user_version, 3);
   const file = resolve('fixtures', 'sermon.json');
   const sermon = importJson(db, file, 'es');
   importJson(db, file, 'en');
   const selected = { sermonId: sermon.id, language: 'es', position: 0 };
   const english = { ...selected, language: 'en' };
   assert.ok(getSlide(db, english));
   toggleBookmark(db, selected);
   recordHistory(db, selected);
   recordHistory(db, english);
   importJson(db, file, 'es');
   db.close();
   db = openDatabase(path);
   assert.equal(activity(db, 'bookmarks').length, 1);
   assert.deepEqual(activity(db, 'history').map(s => s.language), ['en', 'es']);
   assert.ok(getSlide(db, english));
   toggleBookmark(db, selected);
   assert.equal(activity(db, 'bookmarks').length, 0);
   db.close();
 } finally { rmSync(dir, { recursive: true, force: true }); }
});
