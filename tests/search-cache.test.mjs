import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const { openDatabase, importJson, recordHistory, toggleBookmark, activity } = require('../dist-electron/main/database.cjs');
const { importFolder } = require('../dist-electron/main/import-folder.cjs');
const { ContentSearch } = require('../dist-electron/main/search-worker.cjs');
const { TextIndex } = require('../dist-electron/main/text-index.cjs');
const { cachePath, current, metadata, readCache, saveCache } = require('../dist-electron/main/search-cache.cjs');

const partial = {exact:false,whole:false,match:'all'};
function profile(t) {
  const dir = mkdtempSync(join(tmpdir(),'wmb-cache-'));
  const path = join(dir,'wmb.sqlite');
  const cache = cachePath(path);
  const db = openDatabase(path);
  const folder = join(dir,'input');
  mkdirSync(folder);
  let service;
  async function stop() {
    await service?.close();
    service = undefined;
  }
  t.after(async () => {
    await stop();
    db.close();
    rmSync(dir,{recursive:true,force:true});
  });
  function file(id,text,language='es') {
    const filename = join(folder,id+'.'+language+'.json');
    writeFileSync(filename,JSON.stringify({id,titulo:'Libro '+id,parrafos:[text]}));
    return filename;
  }
  importJson(db,file('63-1229E','Jesús, resurrección y vida.'));
  async function ready() {
    const index = new TextIndex(db);
    const expected = metadata(db,index);
    for (let n=0; n<250; n++) {
      const saved = readCache(cache);
      if (saved && current(saved, expected, new TextIndex(db,saved.pages))) return saved;
      await delay(20);
    }
    assert.fail('No se publicó la caché de la revisión actual');
  }
  function start() { return service = new ContentSearch(path); }
  return {dir,db,folder,cache,file,ready,start,stop};
}

test('profile cache survives a restart and activity without rebuilding the text', async t => {
  const {db,dir,cache,ready,start,stop} = profile(t);
  assert.equal(cache,join(dir,'wmb.sqlite.search-cache'));
  assert.equal(cachePath(resolve('data/wmb.sqlite')),undefined);
  assert.equal(readCache(cache),undefined);
  const first = start();
  assert.equal((await first.query('surrec',partial)).length,1);
  const saved = await ready();
  await stop();
  assert.equal(saved.meta.sermons,1);
  assert.equal(saved.meta.paragraphs,1);
  assert.equal(saved.meta.schema,3);
  assert.ok(saved.meta.format);
  assert.match(saved.meta.signature,/^[a-f0-9]{64}$/);
  const index = new TextIndex(db,saved.pages);
  assert.deepEqual([...index.warm()],[]);
  const modified = statSync(cache).mtimeMs;
  const slide = {sermonId:'63-1229E',language:'es',position:0};
  toggleBookmark(db,slide);
  recordHistory(db,slide);
  const next = start();
  assert.equal((await next.query('surreccion',partial)).length,1);
  assert.equal((await next.query('Jesús, resurrección',true)).length,1);
  assert.equal((await next.query('resurreccion',false)).length,1);
  await ready();
  assert.equal(statSync(cache).mtimeMs,modified);
  assert.equal(activity(db,'bookmarks').length,1);
  assert.equal(activity(db,'history').length,1);
});

test('same-size JSON edits, folder imports and offline SQL changes invalidate only affected translations', async t => {
  const {db,folder,file,ready,start,stop} = profile(t);
  const service = start();
  const before = await ready();
  const pending = service.query('surrec',partial);
  importJson(db,file('63-1229E','Un mensaje nuevo.'));
  service.reset();
  assert.deepEqual(await pending,[]);
  assert.deepEqual(await service.query('surrec',partial),[]);
  assert.equal((await service.query('nsaje',partial)).length,1);
  const changed = await ready();
  assert.notEqual(changed.meta.signature,before.meta.signature);
  assert.equal(changed.meta.paragraphs,before.meta.paragraphs);
  file('63-1229E','Otra versión');
  file('63-1229E','English message','en');
  file('51-0503','Segundo sermón');
  const result = await importFolder(db,folder,'es',()=>{});
  assert.equal(result.failed.length,0);
  service.reset();
  assert.deepEqual(await service.query('nsaje',partial),[]);
  assert.equal((await service.query('versi',partial)).length,1);
  assert.equal((await service.query('glish',partial))[0].language,'en');
  const batch = await ready();
  assert.equal(batch.meta.sermons,2);
  assert.equal(batch.meta.paragraphs,3);
  await stop();
  db.exec("UPDATE paragraphs SET text='Nuevo destino' WHERE sermon_id='51-0503'");
  const restored = new TextIndex(db,batch.pages);
  assert.equal(restored.pages.size,2);
  const restarted = start();
  assert.deepEqual(await restarted.query('segundo',partial),[]);
  assert.equal((await restarted.query('estino',partial))[0].sermonId,'51-0503');
  await ready();
  db.exec("UPDATE paragraphs SET text='Texto reemplazado' WHERE sermon_id='51-0503'");
  assert.deepEqual(await restarted.query('estino',partial),[]);
  assert.equal((await restarted.query('mplaza',partial)).length,1);
  await ready();
});

test('Windows publishes the same cache after a temporary sharing violation', {skip: process.platform !== 'win32'}, t => {
  const {cache,db} = profile(t);
  const index = new TextIndex(db);
  Array.from(index.warm());
  const meta = metadata(db,index);
  const fs = require('node:fs');
  const rename = fs.renameSync;
  let calls = 0;
  t.mock.method(fs, 'renameSync', (source, destination) => {
    if (destination === cache && ++calls === 1) throw Object.assign(new Error('locked'), {code:'EPERM'});
    return rename(source,destination);
  });
  saveCache(cache, meta, index.pages);
  assert.equal(calls,2);
  assert.deepEqual(readCache(cache).meta,meta);
});

test('missing, truncated and corrupted files fall back to SQLite and get replaced atomically', async t => {
  const {dir,cache,ready,start,stop} = profile(t);
  start();
  await ready();
  await stop();
  const original = readFileSync(cache);
  const corrupt = Buffer.from(original);
  corrupt[corrupt.length-1] ^= 1;
  for (const bytes of [Buffer.alloc(0), original.subarray(0,-2), corrupt]) {
    writeFileSync(cache,bytes);
    assert.equal(readCache(cache),undefined);
    const service = start();
    assert.equal((await service.query('surrec',partial)).length,1);
    await ready();
    await stop();
    assert.deepEqual(readFileSync(cache),original);
    assert.equal(readdirSync(dir).some(name=>name.endsWith('.tmp')),false);
  }
});
