// electron tests/update-smoke.cjs [path/to/app.asar]
// Use the actual control, preload and renderer without making a public request or opening a browser.
const { app, dialog, ipcMain, Menu, screen, shell } = require('electron');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, readdirSync, readFileSync, writeFileSync, unlinkSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const profile = mkdtempSync(join(tmpdir(), 'wmb-update-'));
app.setPath('userData', profile);
app.setPath('temp', profile);
const staged = () => readdirSync(profile).filter(name => name.startsWith('project-wmb-update-'));
delete process.env.VITE_DEV_SERVER_URL;
const root = resolve(process.argv[2] ?? '.');
const { startControl } = require(join(root, 'dist-electron/main/application.cjs'));
const fetchResult = Promise.withResolvers();
const links = [];
const name = 'Project-WMB-100.0.1-x64-Setup.exe';
const bytes = Buffer.alloc(1024);
bytes.write('MZ');
bytes.writeUInt32LE(128, 60);
bytes.write('PE', 128);
const sha = createHash('sha256').update(bytes).digest('hex');
let requests = 0;
let downloads = 0;
globalThis.fetch = async url => {
  if (url.endsWith('/releases/latest')) { requests++; return fetchResult.promise; }
  assert.equal(url, 'https://github.com/RogerVGX/project-wmb/releases/download/v100.0.1/' + name);
  downloads++;
  if (downloads === 1) return new Response(new ReadableStream({ start(s) { s.enqueue(bytes.subarray(0,256)); } }));
  if (downloads === 2) throw Error('offline');
  if (downloads === 3) return new Response(Buffer.alloc(bytes.length));
  return new Response(bytes);
};
const handoff = [];
app.relaunch = options => handoff.push(options); // No installer is ever executed in this test.
shell.openExternal = async url => { links.push(url); };

async function waitFor(check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await delay(25);
  }
  throw Error('Timeout ' + check);
}

async function run() {
  await app.whenReady();
  screen.getAllDisplays = () => [screen.getPrimaryDisplay()];
  const ready = once(ipcMain, 'control:ready');
  let web;
  startControl(resolve('assets/wmb.ico'), control => {
    control.setContentSize(900, 600);
    web = control.webContents;
    web.setBackgroundThrottling(false);
  });
  const ui = code => web.executeJavaScript(code);
  const reload = async () => {
    const loaded = once(ipcMain, 'control:ready');
    web.reload();
    await loaded;
    await ui('window.wmb.checkForUpdates()');
    await delay(100);
  };
  await ready;
  await waitFor(() => requests > 0);
  assert.equal(await ui("!!document.querySelector('.update-banner')"), false);
  assert.deepEqual(await ui('window.wmb.listSermons()'), []);
  const help = Menu.getApplicationMenu().items.find(item => item.label.replaceAll('&', '') === 'Help');
  help.submenu.items.find(item => item.label === 'Open releases on GitHub').click();
  assert.equal(links.pop(), 'https://github.com/RogerVGX/project-wmb/releases/latest');
  fetchResult.resolve(Response.json({tag_name:'v100.0.1', body:'SHA-256: ' + sha, assets:[{name,size:bytes.length}]}));
  await waitFor(() => ui("!!document.querySelector('.update-banner a')"));
  const link = 'https://github.com/RogerVGX/project-wmb/releases/tag/v100.0.1';
  assert.equal(await ui("document.querySelector('.update-banner a').href"), link);
  assert.ok(await ui("document.querySelector('header').scrollWidth <= innerWidth"));
  await ui("document.querySelector('.update-banner a').click(); window.open('https://example.org/'); void 0");
  await waitFor(() => links.length > 0);
  assert.deepEqual(links, [link]);
  await ui("document.querySelector('.dismiss-update').click()");
  assert.equal(await ui("localStorage.getItem('wmb.dismissedUpdateTag')"), 'v100.0.1');
  await reload();
  assert.equal(await ui("!!document.querySelector('.update-banner')"), false);
  await ui("localStorage.setItem('wmb.dismissedUpdateTag','v100.0.0')");
  await reload();
  assert.equal(await ui("!!document.querySelector('.update-banner')"), true);
  assert.equal(requests, 1);
  console.log('Update banner OK: startup, isolated IPC, external link, tag dismissal and reload');
  const waitText = text => waitFor(() => ui("document.querySelector('.update-banner').textContent.includes(" + JSON.stringify(text) + ")"));
  const click = label => ui("[...document.querySelectorAll('.update-banner button')].find(b => b.textContent === " + JSON.stringify(label) + ").click()");
  await click('Descargar');
  await waitText('25 %');
  await ui('window.wmb.downloadUpdate()');
  assert.equal(downloads, 1);
  assert.equal(staged().length, 1);
  await reload();
  await waitText('25 %');
  await click('Cancelar');
  await waitText('Descarga cancelada');
  assert.deepEqual(staged(), []);
  await waitText('Abrir en GitHub');
  await click('Reintentar');
  await waitText('Comprueba la conexión');
  await waitText('Abrir en GitHub');
  await click('Reintentar');
  await waitText('no coincide');
  assert.deepEqual(staged(), []);
  await ui('window.wmb.installUpdate()');
  assert.deepEqual(handoff, []);
  await click('Reintentar');
  await waitText('SHA-256 verificado');
  assert.equal(requests, 1);
  assert.ok(await ui("document.querySelector('.update-banner').scrollWidth <= innerWidth"));
  console.log('Update progress OK: 25%, reload, duplicate prevention, cancel, offline, mismatch and retry');

  const pending = Promise.withResolvers();
  dialog.showOpenDialog = async () => pending.promise;
  await ui('window.importing = window.wmb.importJson("es"); void 0');
  await click('Instalar');
  await waitText('termine la importación');
  pending.resolve({canceled:false, filePaths:[resolve('fixtures/sermon.json')]});
  await ui('window.importing');
  await ui('window.wmb.listSermons().then(([s]) => window.wmb.setLive({sermonId:s.id,language:s.language,position:0}))');
  const live = await ui('window.wmb.getLive()');
  assert.ok(live);
  const prompts = [];
  dialog.showMessageBox = async (_, options) => {
    prompts.push(options);
    return {response:prompts.length === 1 ? 0 : 1};
  };
  await click('Instalar');
  await waitFor(() => prompts.length === 1);
  await waitText('SHA-256 verificado');
  assert.deepEqual(prompts[0].buttons, ['Cancelar', 'Cerrar e instalar']);
  assert.equal(prompts[0].defaultId, 0);
  assert.deepEqual(await ui('window.wmb.getLive()'), live);
  assert.deepEqual(handoff, []);
  writeFileSync(join(profile, staged()[0], name), 'changed');
  await click('Instalar');
  await waitText('no coincide');
  assert.deepEqual(staged(), []);
  assert.deepEqual(handoff, []);
  await click('Reintentar');
  await waitText('SHA-256 verificado');
  const path = join(profile, staged()[0], name);
  app.once('quit', () => {
    try {
      assert.equal(prompts.length, 3);
      assert.deepEqual(handoff, [{execPath:path, args:[]}]);
      assert.deepEqual(readFileSync(path), bytes);
      unlinkSync(path);
      assert.ok(web.isDestroyed());
      console.log('Update handoff OK: busy import, LIVE on cancel, tamper rejection and single confirmed quit');
    } catch (error) { console.error(error); process.exit(1); }
  });
  await click('Instalar');
}

setTimeout(() => app.exit(2), 30000);
run().catch(error => { console.error(error); app.exit(1); });
