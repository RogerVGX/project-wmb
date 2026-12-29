import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { openDatabase } = require('../dist-electron/main/database.cjs');
const { importFolder } = require('../dist-electron/main/import-folder.cjs');
const root = fileURLToPath(new URL('../',import.meta.url));
const out = join(root,'build-seed');
mkdirSync(out,{recursive:true});
const temp = join(out, randomUUID()+'.sqlite');

// Build from the distribution corpus only. Never copy a personal Electron profile.
const db = openDatabase(':memory:');
try {
  const {imported,failed} = await importFolder(db,join(root,'data','sermons'),'es',()=>{});
  assert.deepEqual(failed,[], 'Hay archivos de sermones inválidos: '+failed.map(f=>f.file).join(', '));
  assert.equal(imported.length,495,'Se requieren los 495 JSON de la biblioteca en data/sermons');
  assert(imported.every(s=>s.language==='es'),'La semilla debe estar en español');
  const count = table => db.prepare('SELECT count(*) n FROM '+table).get().n;
  assert.equal(count('sermons'),495);
  assert.equal(count('translations'),495);
  assert.equal(count('paragraphs'),116274);
  for (const table of ['history','bookmarks','app_settings']) assert.equal(count(table),0);
  db.exec("INSERT INTO paragraph_fts(paragraph_fts) VALUES('optimize')");
  db.exec("INSERT INTO paragraph_fts(paragraph_fts,rank) VALUES('integrity-check',1)");
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  db.prepare('VACUUM INTO ?').run(temp);
  renameSync(temp,join(out,'wmb.sqlite'));
  console.log('Semilla verificada · 495 sermones · 116.274 párrafos · FTS5 OK');
} finally {
  db.close();
  rmSync(temp,{force:true});
}
