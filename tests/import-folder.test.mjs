import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { openDatabase, listSermons, search, getParagraphs } = require('../dist-electron/main/database.cjs');
const { importFolder } = require('../dist-electron/main/import-folder.cjs');

test('folder progress, language fallback, file isolation and replacement in FTS5', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'wmb-batch-'));
  const db = openDatabase(':memory:');
  t.after(async () => { db.close(); await rm(dir, { recursive: true, force: true }); });
  const updates = [];
  const run = () => importFolder(db, dir, 'PT', progress => updates.push(progress));
  assert.deepEqual(await run(), { imported: [], failed: [] });
  updates.length = 0;
  const save = (file, text) => writeFile(join(dir, file), JSON.stringify({
    id: '49-1225', titulo: 'Ejemplo', parrafos: text ? [text] : []
  }));
  await save('49-1225.en.json', '1 English');
  await save('49-1225.es.JSON', '1 Primer texto');
  await writeFile(join(dir, 'broken.json'), '{');
  await save('legacy.json', '1 Olá');
  await save('ignored.txt', '1 Ignorado');
  const first = await run();
  assert.equal(first.imported.length, 3);
  assert.deepEqual(first.failed.map(f => f.file), ['broken.json']);
  assert.deepEqual(updates.map(p => p.completed), [0,1,2,3,4]);
  assert.ok(updates.every(p => p.total === 4));
  assert.deepEqual(listSermons(db).map(s => s.language).sort(), ['en','es','pt']);
  assert.equal(search(db, 'Primer').length, 1);
  await save('49-1225.es.JSON', '1 Segundo texto');
  await save('49-1225.en.json', '');
  const next = await run();
  assert.equal(next.failed.length, 2);
  assert.equal(listSermons(db).length, 3);
  assert.equal(search(db, 'Primer').length, 0);
  assert.equal(search(db, 'Segundo').length, 1);
  assert.equal(getParagraphs(db, '49-1225', 'en')[0].text, '1 English');
  assert.equal(db.prepare('SELECT count(*) AS count FROM paragraphs').get().count, 3);
});
