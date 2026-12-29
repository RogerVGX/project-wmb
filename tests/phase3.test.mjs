import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
const require = createRequire(import.meta.url);
const { splitParagraph } = require('../dist-electron/shared/split.cjs');
const { openDatabase } = require('../dist-electron/main/database.cjs');
const { defaultSettings, readSettings, writeSettings } = require('../dist-electron/main/settings.cjs');
const { PluginServer } = require('../dist-electron/main/plugin-server.cjs');

test('splits without changing original text, preferring boundaries and retaining long words', () => {
 const original = 'Primera oración completa. Segunda oración completa. Tercera oración completa.';
 const chunks = splitParagraph(original, true, 40);
 assert.equal(chunks.join(' '), original);
 assert.ok(chunks.every(c => c.length <= 40));
 assert.deepEqual(splitParagraph(original, false, 40), [original]);
 assert.deepEqual(splitParagraph('a'.repeat(50), true, 40), ['a'.repeat(50)]);
});

test('validates and persists phase 3 settings', () => {
 const db = openDatabase(':memory:');
 const settings = defaultSettings();
 settings.theme = 'light'; settings.sidebarWidth = 420; settings.viewCss.text = 'body { color: red }';
 writeSettings(db, settings);
 assert.deepEqual(readSettings(db), settings);
 assert.throws(() => writeSettings(db, { ...settings, splitLimit: 0 }));
 assert.deepEqual(readSettings(db), settings);
 db.close();
});

test('preserves existing preferences when new settings are introduced', () => {
 const db = openDatabase(':memory:');
 const previous = defaultSettings();
 previous.theme = 'night-blue'; previous.sidebarWidth = 430; previous.viewCss.text = '.old { color: red }';
 delete previous.fontWeight; delete previous.pluginInterval;
 db.prepare('INSERT INTO app_settings(key,value) VALUES (?,?)').run('settings', JSON.stringify(previous));
 const migrated = readSettings(db);
 assert.equal(migrated.theme, 'night-blue');
 assert.equal(migrated.sidebarWidth, 430);
 assert.equal(migrated.viewCss.text, '.old { color: red }');
 assert.equal(migrated.fontWeight, 600);
 assert.equal(migrated.pluginInterval, 250);
 assert.throws(() => writeSettings(db, { ...migrated, pluginInterval: 1 }));
 db.close();
});

test('plugin serves views and CSS, publishes live state over SSE and stops', async () => {
 const probe = createServer();
 await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
 const port = probe.address().port;
 await new Promise(resolve => probe.close(resolve));
 const settings = defaultSettings(); settings.viewCss.text = 'body{color:red}';
 let slide = null;
 const plugin = new PluginServer(() => ({ slide, settings }));
 await plugin.start('127.0.0.1', port);
 try {
   const status = plugin.status();
   assert.equal(status.running, true);
   const html = await (await fetch(status.urls.text)).text();
   assert.match(html, /EventSource/);
   assert.match(html, /pluginInterval/);
   assert.match(html, /--font-weight/);
   assert.match(html, /overflow:auto/);
   assert.doesNotMatch(html, /overflow:hidden/);
   assert.equal(await (await fetch(`http://127.0.0.1:${port}/css/text`)).text(), 'body{color:red}');
   assert.equal((await fetch(`http://127.0.0.1:${port}/unknown`)).status, 404);
   const controller = new AbortController();
   const response = await fetch(`http://127.0.0.1:${port}/events`, { signal: controller.signal });
   const reader = response.body.getReader();
   const decoder = new TextDecoder();
   assert.match(decoder.decode((await reader.read()).value), /"slide":null/);
   assert.equal(plugin.status().clients, 1);
   slide = { sermonId: '1', language: 'es', position: 0, title: 'Prueba', text: 'Hola' };
   plugin.publish();
   assert.match(decoder.decode((await reader.read()).value), /Hola/);
   controller.abort();
 } finally { await plugin.stop(); }
 assert.equal(plugin.status().running, false);
});
