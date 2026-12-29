import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const require = createRequire(import.meta.url);
const { indexCatalog, searchCatalog, initialSources } = require('../dist-electron/shared/catalog.cjs');
const { openDatabase } = require('../dist-electron/main/database.cjs');
const { ContentSearch } = require('../dist-electron/main/search-worker.cjs');

const books = [
  ['61-0101', 'Apocalipsis Capítulo Cuatro, Parte II'],
  ['51-0503', 'Así Como Estuve Con Moisés'],
  ['63-1229E', 'Apartando La Mirada Hacia Jesús'],
  ['63-1229M', 'Otro sermón'],
  ['64-0101', 'Capítulos de Apocalipsis'],
].map(([id,title]) => ({id,title,language:'es',paragraphs:1}));
const index = indexCatalog(books);
const options = { exact:false, whole:true, match:'all' };
const hits = (query, overrides={}) => searchCatalog(index,query,{...options,...overrides});
const ids = (query, overrides) => hits(query,overrides).map(h=>h.sermon.id);

test('catalog defaults, code variants, suffixes, date and language', () => {
  assert.deepEqual(initialSources,{catalog:true,content:false});
  for (const q of ['63-1229E','631229e','63–1229e','1963-12-29E','29/12/1963e']) {
    assert.deepEqual(hits(q),[{sermon:books[2],source:'code'}]);
  }
  assert.deepEqual(ids('63-1229'),['63-1229E','63-1229M']);
  assert.deepEqual(ids('51-0503'),['51-0503']);
  assert.deepEqual(ids('  --- '),[]);
  const both = indexCatalog([books[2],{...books[2],language:'en',title:'Looking Away To Jesus'}]);
  assert.deepEqual(searchCatalog(both,'631229e',options).map(r=>r.sermon.language),['es','en']);
});

test('titles ignore case and diacritics while respecting manual phrase, word and all/any settings', () => {
  for (const q of ['Apocalipsis Capítulo Cuatro','APOCALIPSIS CAPITULO CUATRO','Apocalipsis Capi\u0301tulo Cuatro']) {
    assert.deepEqual(hits(q),[{sermon:books[0],source:'title'}]);
    assert.deepEqual(ids(q,{exact:true}),['61-0101']);
  }
  assert.deepEqual(ids('cuatro apocalipsis'),['61-0101']);
  assert.deepEqual(ids('cuatro apocalipsis',{exact:true,match:'any'}),[]);
  assert.deepEqual(ids('capitulo'),['61-0101']);
  assert.deepEqual(ids('capitulo',{whole:false}),['61-0101','64-0101']);
  assert.deepEqual(ids('moises jesus',{match:'any'}),['51-0503','63-1229E']);
  assert.deepEqual(ids('moises jesus'),[]);
  assert.deepEqual(ids('capitulo cua',{exact:true,whole:false}),['61-0101']);
  assert.deepEqual(ids('capitulo cua',{exact:true}),[]);
  assert.deepEqual(ids('cuatro, parte',{exact:true}),['61-0101']);
});

test('worker combines with catalog, honors old options and refreshes after changes', async t => {
  const folder = mkdtempSync(join(tmpdir(),'wmb-search-'));
  const file = join(folder,'library.sqlite');
  const db = openDatabase(file);
  const service = new ContentSearch(file);
  t.after(async () => {
    await service.close();
    db.close();
    rmSync(folder,{recursive:true,force:true});
  });
  db.exec("INSERT INTO sermons VALUES('51-0503'); INSERT INTO translations VALUES('51-0503','es','Así Como Estuve Con Moisés'); INSERT INTO paragraphs(sermon_id,language,position,text) VALUES('51-0503','es',0,'Jesús, resurrección y vida.')");
  service.reset();
  const [fts, partial, exact] = await Promise.all([
    service.query('jesus vida',options),
    service.query('surrecc',{...options,whole:false}),
    service.query('Jesús, resurrección',true)
  ]);
  assert.deepEqual(fts.map(r=>r.sermonId),['51-0503']);
  assert.deepEqual(partial,fts);
  assert.deepEqual(exact,fts);
  assert.deepEqual([...ids('jesus'),...fts.map(r=>r.sermonId)],['63-1229E','51-0503']);
  db.exec("UPDATE paragraphs SET text='Nuevo párrafo'");
  service.reset();
  assert.deepEqual(await service.query('Jesús',true),[]);
  assert.equal((await service.query('párrafo',false)).length,1);
  assert.equal((await service.query('raf',{...options,whole:false})).length,1);
});
