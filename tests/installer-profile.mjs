// Run only against the isolated profile created by installer-smoke.ps1.
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { activity, importJson, openDatabase, recordHistory, toggleBookmark } from '../dist-electron/main/database.cjs';

const [, , mode, profile] = process.argv;
assert.match(basename(dirname(profile)), /^installer-test-[a-f0-9]{32}$/);
assert.equal(dirname(dirname(profile)), resolve('build-seed'));
assert.match(basename(profile), /^(clean-)?project-wmb$/);
const file = join(profile, 'wmb.sqlite');
assert.ok(existsSync(file), 'The installed program must initialize the database');
const fresh = mode === 'initialize';
const db = fresh ? openDatabase(file) : new DatabaseSync(file, {readOnly:true});
try {
  const count = table => db.prepare('SELECT count(*) n FROM ' + table).get().n;
  if (fresh) {
    assert.equal(count('sermons'), 495);
    assert.equal(count('paragraphs'), 116274);
    assert.equal(count('bookmarks'), 0);
    assert.equal(count('history'), 0);
    console.log('Clean profile OK: 495 sermons, 116274 paragraphs, empty bookmarks and history');
    const fixture = join(profile, 'test.json');
    writeFileSync(fixture, JSON.stringify({id:'wmb-test', titulo:'Prueba local', parrafos:['PersistenciaWMB']}));
    importJson(db, fixture);
    const selection = {sermonId:'wmb-test', language:'es', position:0};
    toggleBookmark(db, selection);
    recordHistory(db, selection);
  }
  assert.equal(count('sermons'), 496);
  assert.equal(count('paragraphs'), 116275);
  for (const key of ['bookmarks', 'history']) {
    assert.equal(count(key), 1);
    assert.equal(activity(db, key)[0]?.text, 'PersistenciaWMB');
  }
  const hits = db.prepare('SELECT count(*) n FROM paragraph_fts WHERE paragraph_fts MATCH ?');
  assert.equal(hits.get('PersistenciaWMB').n, 1);
  assert.ok(hits.get('resurreccion').n > 0);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  console.log('User library, bookmark, history, FTS5 and SQLite integrity OK');
} finally {
  db.close();
}
