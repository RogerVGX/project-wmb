// electron tests/update-smoke.cjs [path/to/app.asar]
// Use the actual control, preload and renderer without making a public request or opening a browser.
const { app, ipcMain, screen, shell } = require('electron');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

app.setPath('userData', mkdtempSync(join(tmpdir(), 'wmb-update-')));
delete process.env.VITE_DEV_SERVER_URL;
const root = resolve(process.argv[2] ?? '.');
const { startControl } = require(join(root, 'dist-electron/main/application.cjs'));
const fetchResult = Promise.withResolvers();
const links = [];
let requests = 0;
globalThis.fetch = async () => { requests++; return fetchResult.promise; };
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
  fetchResult.resolve(Response.json({tag_name:'v100.0.1'}));
  await waitFor(() => ui("!!document.querySelector('.update-banner a')"));
  const link = 'https://github.com/RogerVGX/project-wmb/releases/tag/v100.0.1';
  assert.equal(await ui("document.querySelector('.update-banner a').href"), link);
  assert.ok(await ui("document.querySelector('header').scrollWidth <= innerWidth"));
  await ui("document.querySelector('.update-banner a').click(); window.open('https://example.org/'); void 0");
  await waitFor(() => links.length > 0);
  assert.deepEqual(links, [link]);
  await ui("document.querySelector('.update-banner button').click()");
  assert.equal(await ui("localStorage.getItem('wmb.dismissedUpdateTag')"), 'v100.0.1');
  await reload();
  assert.equal(await ui("!!document.querySelector('.update-banner')"), false);
  await ui("localStorage.setItem('wmb.dismissedUpdateTag','v100.0.0')");
  await reload();
  assert.equal(await ui("!!document.querySelector('.update-banner')"), true);
  assert.equal(requests, 1);
  console.log('Update banner OK: startup, isolated IPC, external link, tag dismissal and reload');
}

setTimeout(() => app.exit(2), 30000);
run().then(() => app.exit(0)).catch(error => { console.error(error); app.exit(1); });
