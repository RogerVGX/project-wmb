// node tests/cache-startup.cjs <library.sqlite> — run after npm run build.
const { DatabaseSync, backup } = require('node:sqlite');
const { mkdtempSync, statSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { spawnSync } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const assert = require('node:assert/strict');

async function benchmark() {
  const profile = mkdtempSync(join(tmpdir(), 'wmb-startup-'));
  const path = join(profile,'wmb.sqlite');
  try {
    const source = new DatabaseSync(process.argv[2],{readOnly:true});
    try { await backup(source,path); } finally { source.close(); }
    const copy = new DatabaseSync(path);
    copy.exec('DELETE FROM app_settings');
    copy.close();
    let mtime;
    for (const session of ['cold','restart']) {
      const result = spawnSync(require('electron'), [__filename,profile,session],
        {stdio:'inherit',windowsHide:true,timeout:60000});
      assert.equal(result.status,0);
      const saved = statSync(path+'.search-cache');
      if (mtime) assert.equal(saved.mtimeMs,mtime,'Unexpected rebuild');
      mtime = saved.mtimeMs;
      console.log('Cache bytes',saved.size);
    }
  } finally {
    rmSync(profile,{recursive:true,force:true,maxRetries:3});
  }
}

async function session() {
  const { app, BrowserWindow } = require('electron');
  const profile = process.argv[2];
  app.setPath('userData',profile);
  delete process.env.VITE_DEV_SERVER_URL;
  app.on('browser-window-created',(_,win)=>{
    win.webContents.setBackgroundThrottling(false);
    win.hide();
  });
  require('../dist-electron/main/index.cjs');
  await app.whenReady();
  const control = () => BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/dist/index.html') && !w.webContents.getURL().includes('#projection'));
  for (let i=0;i<300 && !control();i++) await wait(50);
  const win = control();
  const ui = code => win.webContents.executeJavaScript(code);
  for (let i=0; i<300 && !await ui("!!document.querySelector('.list-item')"); i++) await wait(25);
  const result = await ui('('+measure.toString()+')()');
  console.log(process.argv[3],result);
  const { readCache } = require('../dist-electron/main/search-cache.cjs');
  for (let i=0;i<200;i++) {
    const snapshot = readCache(join(profile,'wmb.sqlite.search-cache'));
    if (snapshot) {
      assert.equal(snapshot.meta.sermons,495);
      assert.equal(snapshot.meta.paragraphs,116274);
      return app.exit(0);
    }
    await wait(50);
  }
  throw Error('Cache not published');
}

async function measure() {
  const $ = selector => document.querySelector(selector);
  const input = $('input[type=search]');
  $('[name=catalog]').click();
  $('[name=content]').click();
  $('[name=whole]').click();
  async function time(query) {
    const start = performance.now();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,query);
    input.dispatchEvent(new Event('input',{bubbles:true}));
    do {
      if (performance.now()-start>15000) throw Error('Partial search timed out');
      await new Promise(done=>setTimeout(done,4));
    } while (!$('.sidebar-list .empty')?.textContent.includes('Sin resultados'));
    return Math.round(performance.now()-start);
  }
  return {firstPartialMs:await time('zzsincoincidencia'), repeatedMs:await time('zzsincoincidencia2')};
}

if (process.versions.electron) session().catch(e=>{ console.error(e); require('electron').app.exit(1); });
else benchmark().catch(e=>{ console.error(e); process.exitCode=1; });
