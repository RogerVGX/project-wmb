import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { openDatabase, search } = require('../dist-electron/main/database.cjs');
const { defaultSettings, readSettings, writeSettings } = require('../dist-electron/main/settings.cjs');
const { adjacent, sameSelection } = require('../dist-electron/shared/navigation.cjs');
const { publicState } = require('../dist-electron/main/plugin-view.cjs');

test('legacy shared weight migrates once and HTML weight persists independently of Public', t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const { pluginFontWeight, ...legacy } = defaultSettings();
  assert.equal(pluginFontWeight, 600);
  legacy.fontWeight = 500;
  legacy.html.text.bold = true;
  legacy.viewCss.text = '#text { color: blue }';
  db.prepare("INSERT INTO app_settings VALUES ('settings',?)").run(JSON.stringify(legacy));
  const migrated = readSettings(db);
  assert.equal(migrated.pluginFontWeight, 500);
  writeSettings(db, { ...migrated, fontWeight: 800 });
  const saved = readSettings(db);
  const html = publicState({ slide: null, settings: saved }).settings;
  assert.equal(saved.fontWeight, 800);
  assert.equal(html.fontWeight, 500);
  assert.equal(html.html.text.fontWeight, 700);
  assert.equal(html.html.widescreen.fontWeight, 500);
  assert.equal(html.viewCss.text, legacy.viewCss.text);
  writeSettings(db, { ...saved, pluginFontWeight: 400 });
  assert.deepEqual(readSettings(db), { ...saved, pluginFontWeight: 400 });
  assert.throws(() => writeSettings(db, { ...saved, pluginFontWeight: 450 }));
  assert.equal(readSettings(db).pluginFontWeight, 400);
});

test('navigation crosses fragment boundaries in both directions without wrapping', () => {
  const texts = ['Uno dos tres', 'Cuatro'];
  const settings = { splitEnabled: true, splitLimit: 7 };
  const step = (at, delta) => adjacent(at, delta, settings, pos => texts[pos]);
  const start = { sermonId: '1', language: 'es', position: 0 };
  const second = { ...start, part: 1 };
  const end = { ...start, position: 1, part: 0 };
  assert.equal(step(start, -1), null);
  assert.deepEqual(step(start, 1), second);
  assert.deepEqual(step(second, 1), end);
  assert.deepEqual(step(end, -1), second);
  assert.equal(step(end, 1), null);
  assert.ok(sameSelection(step(second, -1), start));
  assert.ok(!sameSelection(second, start));
  assert.ok(!sameSelection(start, { ...start, language: 'en' }));
  settings.splitEnabled = false;
  assert.deepEqual(step(start, 1), end);
});

test('literal phrase keeps punctuation, internal spaces, accents and word order before limiting results', t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  db.exec("INSERT INTO sermons VALUES ('1'); INSERT INTO translations VALUES ('1','es','Sermón')");
  const insert = db.prepare("INSERT INTO paragraphs(sermon_id,language,position,text) VALUES('1','es',?,?)");
  for (let i = 0; i < 110; i++) insert.run(i, 'verdad antes de la fe');
  insert.run(110, 'La FE, verdad y oración.');
  insert.run(111, 'Fe  verdad y oracion.');
  assert.equal(search(db, 'fe verdad').length, 100);
  assert.equal(search(db, 'fe verdad', true).length, 0);
  assert.deepEqual(search(db, 'fe, verdad', true).map(p => p.position), [110]);
  assert.deepEqual(search(db, 'ORACIÓN', true).map(p => p.position), [110]);
  assert.deepEqual(search(db, 'fe  verdad', true).map(p => p.position), [111]);
  assert.equal(search(db, '" OR *', true).length, 0);
});

test('existing preferences and CSS survive adding independent HTML outputs', t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const { html, ...old } = defaultSettings();
  old.theme = 'light';
  old.viewCss.text = '#text { color: blue }';
  db.prepare("INSERT INTO app_settings VALUES ('settings', ?)").run(JSON.stringify(old));
  const current = readSettings(db);
  assert.deepEqual(current.html, html);
  Object.assign(current.html.text, { noWrap: true, lineHeight: 145, font: 'Georgia', color: '#123456', dataTag: true });
  writeSettings(db, current);
  assert.deepEqual(readSettings(db), current);
  assert.equal(current.theme, 'light');
  assert.equal(current.viewCss.text, old.viewCss.text);
  assert.deepEqual(current.html.standard, html.standard);
  for (const invalid of [{lineHeight: -1}, {color:'red;'}, {image:'file:///private'}, {font:'unknown'}, {vertical:'low'}]) {
    const next = structuredClone(current);
    Object.assign(next.html.text, invalid);
    assert.throws(() => writeSettings(db, next), /HTML/);
  }
  assert.deepEqual(readSettings(db), current);
});

test('search supports whole words, partial words, all or any, and phrase boundaries', t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  db.exec("INSERT INTO sermons VALUES('1'); INSERT INTO translations VALUES('1','es','Uno')");
  const add = db.prepare("INSERT INTO paragraphs(sermon_id, language, position, text) VALUES ('1','es',?,?)");
  ['Fe y Dios', 'Dios', 'Feliz día', 'Café y Dios', 'Café y Dios, fe y Dios'].forEach((text, i) => add.run(i, text));
  const ids = (query, whole, match, exact = false) =>
    search(db, query, { exact, whole, match }).map(row => row.position).sort();
  assert.deepEqual(ids('fe dios', true, 'all'), [0, 4]);
  assert.deepEqual(ids('fe dios', true, 'any'), [0, 1, 3, 4]);
  assert.deepEqual(ids('fe dios', false, 'all'), [0, 3, 4]);
  assert.deepEqual(ids('fe dios', false, 'any'), [0, 1, 2, 3, 4]);
  assert.deepEqual(ids('fé y Dios', true, 'any', true), []);
  assert.deepEqual(ids('fé y Dios', false, 'all', true), [3, 4]);
  assert.deepEqual(ids('Fe y Dios', true, 'any', true), [0, 4]);
});

test('legacy blank sheets acquire presets once and intentionally cleared CSS stays blank', t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const previous = defaultSettings();
  previous.viewCss.standard = '';
  previous.viewCss.text = 'body { color: lime }';
  db.prepare("INSERT INTO app_settings VALUES ('settings',?)").run(JSON.stringify(previous));
  const current = readSettings(db);
  assert.equal(current.viewCss.standard, defaultSettings().viewCss.standard);
  assert.equal(current.viewCss.text, previous.viewCss.text);
  current.viewCss.standard = '';
  current.showCredit = false;
  writeSettings(db, current);
  assert.deepEqual(readSettings(db), current);
});
