// Run manually with electron tests/electron-smoke.cjs after npm run build.
const { app, BrowserWindow, Menu, dialog, screen } = require('electron');
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');
const { createServer } = require('node:net');
const { openDatabase, importJson } = require('../dist-electron/main/database.cjs');
const profile = mkdtempSync(join(tmpdir(), 'wmb-smoke-'));
app.setPath('userData', profile);
delete process.env.VITE_DEV_SERVER_URL;
// A missing public release must leave the complete projection workflow usable.
globalThis.fetch = async () => new Response(null, {status:404});
const db = openDatabase(join(profile, 'wmb.sqlite'));
importJson(db, join(__dirname, '../fixtures/sermon.json'));
db.close();

app.on('browser-window-created', (_, win) => {
  win.webContents.setBackgroundThrottling(false);
  win.webContents.on('console-message', details => {
    if (details.level === 'error') console.error(details.message);
  });
});
// Simulate a projector on the test desktop. Use real windows and IPC without
// ever sending test content to a physically connected projector.
let external;
let connected = true;
app.whenReady().then(()=>{
  const laptop = screen.getPrimaryDisplay();
  external = {...laptop, id:laptop.id+1, label:'Proyector de prueba'};
  screen.getAllDisplays = () => connected ? [laptop, external] : [laptop];
});
require('../dist-electron/main/index.cjs');

async function waitFor(read, timeout = 5000) {
  for (let i = 0; i < timeout/50; i++) {
    if (await read()) return;
    await delay(50);
  }
  throw new Error('Timeout ' + read);
}

async function run() {
  await app.whenReady();
  const splash = BrowserWindow.getAllWindows().find(w => w.isVisible() || w.getTitle() === 'Iniciando Project WMB') ?? BrowserWindow.getAllWindows()[0];
  await waitFor(() => splash.isVisible() && splash.webContents.getURL().includes('splash.html'));
  const logoAt = performance.now();
  const bounds = splash.getBounds(), primaryScreen = screen.getPrimaryDisplay().bounds;
  assert.ok(Math.abs(bounds.x+bounds.width/2-primaryScreen.x-primaryScreen.width/2)<3);
  assert.ok(Math.abs(bounds.y+bounds.height/2-primaryScreen.y-primaryScreen.height/2)<3);
  const splashUi = code => splash.webContents.executeJavaScript(code);
  await waitFor(()=>splashUi("!!window.splashFinished"));
  const milestones = splashUi(`(async()=>{
    const root=document.querySelector('main'), panel=document.querySelector('section');
    const open=root.getAnimations()[0], fade=panel.getAnimations()[0];
    const start=open.startTime, motion=open.effect.getTiming(), light=fade.effect.getTiming();
    await fade.finished;
    return [motion.delay,motion.duration,light.delay-motion.delay,light.duration,document.timeline.currentTime-start];
  })()`);
  assert.equal(await splash.webContents.executeJavaScript("document.querySelector('img').naturalWidth"),226);
  assert.equal(await splash.webContents.executeJavaScript("document.querySelector('.version').textContent"), 'v' + require('../package.json').version);
  if (process.env.WMB_TEST_CAPTURE === '1') {
    await Promise.all([['brand',40],['splash',8450]].map(async ([name,ms]) => {
      await delay(ms);
      const frame = await splash.webContents.capturePage();
      require('node:fs').writeFileSync(join(__dirname, '../dist/', name + '.png'),frame.toPNG());
    }));
  }
  const [logo,duration,offset,fade,complete] = await milestones;
  assert.deepEqual([logo,offset],[7000,370]);
  assert.ok((duration===650 && fade===520) || (duration===10 && fade===10));
  assert.ok(complete>=7000+370+fade-2);
  assert.ok(BrowserWindow.getAllWindows().every(win=>win===splash || !win.isVisible()));
  const panelAt = performance.now();
  await waitFor(() => splash.isDestroyed(),20000);
  const total = performance.now()-logoAt;
  assert.ok(total>=14000);
  if (process.env.WMB_TEST_CAPTURE !== '1') assert.ok(performance.now()-panelAt>=6900);
  console.log('Splash timings (ms)',{logo,duration,offset,fade,complete,total});
  const control = BrowserWindow.getAllWindows().find(win=>win.isVisible());
  assert.ok(control.isVisible());
  assert.ok(control.isMaximized(), 'Control starts maximized');
  const ui = code => control.webContents.executeJavaScript(code);
  const capture = async (name,win=control) => {
    if (process.env.WMB_TEST_CAPTURE === '1') {
      const shot = await win.webContents.capturePage();
      const image = win===control ? shot.resize({width:1050}) : shot;
      require('node:fs').writeFileSync(join(__dirname, '../dist/', name + '.png'),image.toPNG());
    }
  };
  await waitFor(() => ui("!!document.querySelector('.list-item')"));
  assert.equal(await ui('window.wmb.checkForUpdates()'), null);
  assert.equal(await ui("document.querySelector('.update-banner, .alert')"), null);
  const prepared = BrowserWindow.getAllWindows().find(win=>win!==control);
  assert.ok(prepared && !prepared.isVisible(), 'Secondary prepared in the background');
  assert.equal(await ui("window.wmb.displays().then(ds=>ds.find(d=>d.selected && !d.active)?.id)"),external.id);
  assert.equal(await ui('window.wmb.getLive()'),null);
  assert.equal(await ui('window.wmb.history().then(list=>list.length)'),0);
  await waitFor(()=>ui("document.querySelector('.output-status').textContent==='PANTALLA LISTA'"));
  await ui("document.querySelector('.display-open').click()");
  await waitFor(()=>ui("document.querySelector('select[name=monitor]')?.value==='"+external.id+"'"));
  const monitorName = '2 · '+external.label;
  assert.equal(await ui("document.querySelector('select[name=monitor]').selectedOptions[0].textContent"),monitorName);
  assert.equal(await ui("document.querySelector('.live-monitor').textContent"),monitorName);
  const identify = () => ui("document.querySelector('.identify-displays').click()");
  const badges = () => BrowserWindow.getAllWindows().filter(w=>w.isVisible() && /^Pantalla \d+$/.test(w.getTitle()));
  await identify();
  await waitFor(()=>badges().length===2);
  const originals = badges();
  assert.deepEqual(originals.map(w=>w.getTitle()).sort(),['Pantalla 1','Pantalla 2']);
  for (const win of originals) {
    assert.equal(win.isFocusable(),false);
    assert.equal(await win.webContents.executeJavaScript("document.querySelector('strong').textContent"),win.getTitle().split(' ')[1]);
  }
  await identify();
  await delay(120);
  assert.ok(originals.every(w=>w.isVisible()) && badges().length===2);
  await capture('display-picker');
  await capture('display-number', originals.find(w=>w.getTitle()==='Pantalla 2'));
  assert.ok(!prepared.isVisible() && await ui("!!document.querySelector('.display-dialog[open]')"));
  assert.equal(await ui('window.wmb.getLive()'),null);
  await waitFor(()=>originals.every(w=>w.isDestroyed()));
  await ui("document.querySelector('.display-dialog .dialog-bar button').click()");
  await waitFor(()=>ui("!document.querySelector('.display-dialog')"));
  assert.equal(await ui("document.querySelector('header small').textContent"),'Only Believe');
  assert.ok(await ui("!!document.querySelector('aside .display-open') && !document.querySelector('header .display-open, aside .import, .card-actions .primary')"));
  const menu = Menu.getApplicationMenu().items.map(i => i.label.replaceAll('&',''));
  console.log('Menu', menu);
  for (const name of ['File','Edit','View','Window','Help','Tools','Theme']) assert.ok(menu.includes(name),name);
  await ui("document.querySelector('.list-item').click()");
  await waitFor(() => ui("!!document.querySelector('.paragraph')"));
  await ui("document.querySelector('.paragraph').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))");
  await waitFor(() => ui("!!document.querySelector('.live-badge')"));
  await waitFor(()=>prepared.isVisible() && ui("document.querySelector('.output-status').textContent==='EN PANTALLA'"));
  await waitFor(()=>prepared.webContents.executeJavaScript("!!document.querySelector('.projection p')"));
  const beforeIdentify = await ui('window.wmb.getLive()');
  if (process.env.WMB_TEST_CAPTURE === '1') await delay(180);
  await capture('live-monitor');
  await ui('window.wmb.identifyDisplays()');
  assert.equal(badges().length,2);
  assert.deepEqual(await ui('window.wmb.getLive()'),beforeIdentify);
  assert.ok(prepared.isVisible());
  connected=false;
  screen.emit('display-removed',{},external);
  await waitFor(()=>prepared.isDestroyed() && ui("document.querySelector('.output-status').textContent==='SIN PANTALLA SECUNDARIA'"));
  assert.equal(await ui('window.wmb.getLive()'),null);
  assert.ok(await ui("!!document.querySelector('.paragraph.selected') && !document.querySelector('.dot.green')"));
  assert.equal(badges().length,0);
  assert.equal(await ui("document.querySelector('.live-monitor')===null"),true);
  console.log('Display identification, automatic dismissal, LIVE name and hot unplug OK');
  connected=true;
  screen.emit('display-added',{},external);
  await waitFor(()=>ui("document.querySelector('.output-status').textContent==='PANTALLA LISTA'"));
  assert.equal(await ui('window.wmb.getLive()'),null);
  connected=false;
  screen.emit('display-removed',{},external);
  await waitFor(()=>ui("document.querySelector('.output-status').textContent==='SIN PANTALLA SECUNDARIA'"));
  await ui("document.querySelector('.paragraph').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))");
  await waitFor(() => ui("!!document.querySelector('.live-badge')"));
  const htmlSlide = await ui('window.wmb.getLive()');
  connected=true;
  screen.emit('display-added',{},external);
  const standby = BrowserWindow.getAllWindows().find(win=>win!==control);
  await waitFor(()=>standby && !standby.webContents.isLoading() && standby.webContents.getURL().endsWith('#projection'));
  assert.equal(standby.isVisible(),false);
  assert.equal(await standby.webContents.executeJavaScript('window.wmb.getLive()'),null);
  await waitFor(()=>ui("document.querySelector('.output-status').textContent==='SIN PROYECCIÓN'"));
  connected=false;
  screen.emit('display-removed',{},external);
  assert.deepEqual(await ui('window.wmb.getLive()'),htmlSlide);
  console.log('Automatic target, first LIVE, unplug, Preview retained, hot plug and HTML-only LIVE OK');
  const reference = 'La Fe Es La Sustancia • 47-0412';
  assert.equal(await ui("document.querySelector('.list-item strong').textContent"),'La Fe Es La Sustancia');
  assert.equal(await ui("document.querySelector('.list-item span').textContent"),'47-0412 • ES • 276 párrafos');
  for (const selector of ['.reader-heading h2','.preview-card .wmb-stage small','.live-content small']) {
    assert.equal(await ui("document.querySelector('"+selector+"')?.textContent"), reference, selector);
  }
  const press = (keyCode, target = control) => {
    target.webContents.sendInputEvent({ type:'keyDown', keyCode });
    if (keyCode !== 'Escape') target.webContents.sendInputEvent({ type:'keyUp', keyCode });
  };
  const preview = index => waitFor(() => ui("document.querySelectorAll('.paragraph')[" + index + "].classList.contains('selected')"));
  const emitting = index => waitFor(() => ui("document.querySelectorAll('.paragraph')[" + index + "].classList.contains('on-air') && !!document.querySelector('.dot.green')"));
  async function idle() {
    await waitFor(() => ui("!document.querySelector('.live-badge,.on-air,.dot.green') && !document.querySelector('.live-content').textContent && getComputedStyle(document.querySelector('.live-content')).backgroundColor==='rgb(0, 0, 0)'"));
    assert.equal(await ui('window.wmb.getLive()'), null);
  }
  control.focus();
  await delay(100);
  press('Down');
  await preview(1);
  press('Down');
  await preview(2);
  await waitFor(() => ui("document.activeElement.matches('.paragraph.selected')"));
  await emitting(0);
  press('Right');
  await emitting(1);
  await preview(2);
  press('Left');
  await emitting(0);
  press('Return');
  await emitting(2);
  press('Up');
  await preview(1);
  await emitting(2);
  press('Return');
  await emitting(1);
  console.log('Preview, Enter and independent Live navigation OK');
  assert.ok(await ui("document.querySelector('.reader').getBoundingClientRect().right < document.querySelector('.previews').getBoundingClientRect().left"));
  await delay(80);
  await capture('workspace');
  press('Escape');
  await idle();
  press('Right');
  await delay(100);
  await idle();
  await preview(1);
  await capture('idle');
  press('Up');
  await preview(0);
  await ui("document.querySelector('.display-open').click()");
  await waitFor(() => ui("!!document.querySelector('dialog[open]')"));
  const chooseWeight = (name, weight) => ui(`{
    const field = document.querySelector('select[name=${name}]');
    field.value = '${weight}';
    field.dispatchEvent(new Event('change',{bubbles:true}));
  }`);
  await chooseWeight('fontWeight', 800);
  await waitFor(() => ui("getComputedStyle(document.querySelector('.sample')).fontWeight==='800'"));
  await ui("document.querySelectorAll('dialog nav button')[2].click()");
  await waitFor(() => ui("!!document.querySelector('.general')"));
  assert.equal(await ui("document.querySelector('select[name=pluginFontWeight]').value"), '600');
  await chooseWeight('pluginFontWeight', 500);
  await waitFor(() => ui("getComputedStyle(document.querySelector('.sample')).fontWeight==='500'"));
  assert.equal(await ui("document.querySelector('dialog').scrollWidth > document.querySelector('dialog').clientWidth"),false);
  await delay(100);
  await capture('settings');
  await ui("document.querySelector('.general .checks input').click()");
  await waitFor(() => ui("getComputedStyle(document.querySelector('.sample')).fontWeight==='700'"));
  await ui("document.querySelector('.accept').click()");
  await waitFor(() => ui("!document.querySelector('dialog')"));
  assert.equal(await ui("window.wmb.getSettings().then(s=>s.html.text.bold)"),true);
  assert.deepEqual(await ui("window.wmb.getSettings().then(s=>[s.fontWeight,s.pluginFontWeight])"),[800,500]);
  assert.ok(await ui("window.wmb.search('Apenas sabemos', true).then(rows => rows.length)"));
  const tools = Menu.getApplicationMenu().items.find(item => item.label === 'Tools');
  const split = tools.submenu.items.find(item => item.label === 'Split long paragraphs').submenu;
  split.items.find(item => item.label === '100 characters').click();
  await waitFor(() => ui("document.querySelector('.paragraph p').textContent.length <= 100"));
  const first = () => ui("window.wmb.setLive({sermonId:'47-0412', language:'es', position:0})");
  await first();
  await emitting(0);
  press('Right');
  await emitting(1);
  assert.equal((await ui("window.wmb.getLive()")).part, 1);
  assert.equal(await ui("document.querySelector('.live-content small').textContent"),reference);
  press('Left');
  await emitting(0);
  split.items.find(item => item.label === 'Disabled').click();
  await waitFor(() => ui("document.querySelector('.paragraph p').textContent.length > 100"));
  const primary = await ui('window.wmb.displays().then(ds => ds.find(d => d.primary).id)');
  async function visibleOutput(index) {
    await emitting(index);
    await waitFor(() => ui("document.querySelector('.previews').textContent.includes('EN PANTALLA')"));
    const outputs = BrowserWindow.getAllWindows().filter(w => w !== control);
    assert.equal(outputs.length, 1, 'LIVE must recover the selected projection after Escape');
    const [output] = outputs;
    await waitFor(() => output.isVisible() && !output.isMinimized() && output.isFullScreen() && !output.webContents.isLoading());
    assert.equal(screen.getDisplayMatching(output.getBounds()).id, primary);
    const expected = await ui("document.querySelector('.live-content p').textContent");
    assert.equal(expected, require('../fixtures/sermon.json').parrafos[index]);
    await waitFor(() => output.webContents.executeJavaScript(
      "document.querySelector('.projection p')?.textContent === " + JSON.stringify(expected)));
    await waitFor(() => output.webContents.executeJavaScript("getComputedStyle(document.querySelector('.projection p')).fontWeight==='800'"));
    assert.equal(await output.webContents.executeJavaScript("document.querySelector('.projection small').textContent"),reference);
    return output;
  }
  for (const focus of ['projection', 'control']) {
    await first();
    await emitting(0);
    if (focus === 'projection') {
      assert.equal(BrowserWindow.getAllWindows().length, 1, 'Never automatically project on the laptop');
      assert.ok(await ui("document.querySelector('.previews').textContent.includes('SIN PANTALLA SECUNDARIA')"));
      await ui("document.querySelector('aside .display-open').click()");
      await waitFor(() => ui("!!document.querySelector('select[name=monitor]')"));
      assert.equal(await ui("document.querySelector('select[name=monitor]').value"), '');
      assert.equal(await ui("document.querySelector('.public-settings').textContent.includes('Abrir pantalla')"), false);
      await ui(`{
        const picker = document.querySelector('select[name=monitor]');
        picker.value = '${primary}';
        picker.dispatchEvent(new Event('change',{bubbles:true}));
      }`);
      await waitFor(() => ui("!document.querySelector('.display-dialog')"));
    }
    const projection = await visibleOutput(0);
    const target = focus === 'control' ? control : projection;
    target.focus();
    await delay(160);
    press('Right', target);
    await emitting(1);
    if (focus === 'projection') {
      press('Down', target);
      await preview(2);
      await emitting(1);
      press('Return', target);
      await emitting(2);
      await waitFor(() => projection.webContents.executeJavaScript(
        "document.querySelector('.projection p')?.textContent === " + JSON.stringify((require('../fixtures/sermon.json').parrafos[2]))
      ));
    }
    press('Escape', target);
    await waitFor(() => projection.isDestroyed());
    await idle();
    console.log('Esc closed projection with focus on', focus);
  }
  await ui("document.querySelectorAll('.paragraph')[3].click();document.querySelectorAll('.paragraph')[3].focus()");
  await preview(3);
  press('Return');
  const restarted = await visibleOutput(3);
  restarted.hide();
  await ui("document.querySelectorAll('.paragraph')[4].dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))");
  assert.equal(await visibleOutput(4), restarted, 'A hidden output should be reused');
  restarted.minimize();
  await waitFor(() => restarted.isMinimized());
  await waitFor(() => ui("document.querySelector('.output-status').textContent!=='EN PANTALLA'"));
  await first();
  assert.equal(await visibleOutput(0), restarted, 'A minimized output should be restored');
  restarted.destroy();
  await idle();
  await ui("document.querySelectorAll('.paragraph')[5].dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))");
  const reopened = await visibleOutput(5);
  press('Escape', reopened);
  await waitFor(() => reopened.isDestroyed());
  await idle();
  await ui(`(async () => {
    const next = {sermonId:'47-0412',language:'es',position:6};
    await window.wmb.setLive(next);
    await window.wmb.closeProjection();
    await window.wmb.setLive({...next,position:7});
  })()`);
  const newest = await visibleOutput(7);
  press('Escape', newest);
  await idle();
  console.log('LIVE recovered after Esc, hide, minimize, external close and rapid restart');
  tools.submenu.items.find(item => item.label === 'Plugin').click();
  await waitFor(() => ui("!!document.querySelector('.plugin-panel')"));
  await delay(150);
  await capture('plugin');
  await first();
  await emitting(0);
  press('Escape');
  await idle();
  assert.ok(await ui("!!document.querySelector('.plugin-panel[open]')"));
  await ui("document.querySelectorAll('.plugin-panel nav button')[1].click()");
  await waitFor(() => ui("document.querySelectorAll('.layout-option button').length===4"));
  assert.equal(await ui("document.querySelectorAll('.layout-option span').length"),4);
  assert.equal(await ui("document.querySelector('.plugin-config-page').textContent.includes('Peso de fuente')"),false);
  await capture('plugin-settings');
  await ui("document.querySelector('.layout-option button').click()");
  await waitFor(() => ui("!!document.querySelector('.css-editor')"));
  await delay(100);
  await capture('editor');
  await ui("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'F5',bubbles:true,cancelable:true}))");
  await waitFor(() => ui("document.querySelector('.plugin-foot').textContent.includes('guardado')"));
  await ui("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape', bubbles:true}))");
  await waitFor(() => ui("!document.querySelector('.css-editor')"));
  await ui("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape', bubbles:true}))");
  await waitFor(() => ui("!document.querySelector('.plugin-panel')"));
  await idle();

  await require('./theme-workspace.cjs')({control,profile,waitFor,ui,capture,first,visibleOutput,press,idle});
  const probe = createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const status = await ui("window.wmb.pluginStart('127.0.0.1'," + port + ")");
  const win = new BrowserWindow({show:false, useContentSize:true, width:1920, height:1080});
  const source = code => win.webContents.executeJavaScript(code);
  const viewport = async (width, height) => {
    const size = { width, height };
    win.webContents.enableDeviceEmulation({
      screenPosition:'desktop', viewSize:size, screenSize:size, deviceScaleFactor:1,
      viewPosition:{x:0,y:0}, scale:1
    });
    await waitFor(() => source('innerWidth === ' + width + ' && innerHeight === ' + height));
  };
  await ui(`window.wmb.getSettings().then(s => {
    const sample = document.createElement('canvas');
    sample.width=4;
    sample.height=4;
    s.html.widescreen.image = sample.toDataURL('image/png');
    return window.wmb.saveSettings(s);
  })`);
  const paragraphs = require('../fixtures/sermon.json').parrafos;
  const lengths = paragraphs.map(p => p.length);
  const positions = [lengths.indexOf(Math.min(...lengths)), lengths.indexOf(Math.max(...lengths))];
  for (const name of ['text','widescreen','standard','text-aux-control']) {
    await win.loadURL(status.urls[name]);
    await viewport(1920, 1080);
    for (const position of positions) {
      await ui("window.wmb.setLive({sermonId:'47-0412',language:'es',position:" + position + "})");
      await waitFor(() => source("document.getElementById('text').textContent.length===" + lengths[position]));
      assert.equal(await source("document.getElementById('title').textContent"),reference);
      assert.equal(await source("getComputedStyle(document.getElementById('text')).fontWeight"), name === 'text' ? '700' : '500');
      const metrics = await source(`(() => {
        const bounds = document.querySelector('#stage').getBoundingClientRect();
        const area = document.querySelector('#content').getBoundingClientRect();
        return { font:getComputedStyle(document.querySelector('#text')).fontSize,
          clipped:area.top < bounds.top-1 || area.bottom > bounds.bottom+1 ||
          document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight };
      })()`);
      const style = await source(`(() => {
        const stage = document.querySelector('#stage').getBoundingClientRect();
        return {width:stage.width/innerWidth, right:stage.right/innerWidth, top:stage.top/innerHeight,
          background:getComputedStyle(document.body).backgroundColor,
          gradient:getComputedStyle(document.body).backgroundImage};
      })()`);
      if (name === 'widescreen') assert.match(style.gradient, /image\/widescreen/);
      if (name === 'standard') assert.ok(style.width < 0.25 && style.right > 0.99);
      if (name === 'text') assert.ok(style.top > 0.65 && style.gradient.includes('linear-gradient'));
      if (name === 'text-aux-control') assert.match(style.background,/0\.4\d*\)/);
      console.log(name, lengths[position], metrics);
      assert.equal(metrics.clipped,false);
    }
  }
  await ui(`window.wmb.getSettings().then(s => {
    Object.assign(s.html.text, { noWrap:true, dataTag:true, horizontal:'right' });
    s.viewCss.text = '#text { color: rgb(123, 45, 67); }';
    return window.wmb.saveSettings(s);
  })`);
  await win.loadURL(status.urls.text);
  await viewport(854, 480);
  await waitFor(() => source("getComputedStyle(document.getElementById('text')).color==='rgb(123, 45, 67)' && !!document.getElementById('content').dataset.sermonId"));
  const lineFits = () => source(`(() => {
    const range=document.createRange();
    range.selectNodeContents(document.getElementById('text'));
    const rect=range.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
  })()`);
  assert.equal(await lineFits(),true,'unwrapped text');
  await ui(`window.wmb.getSettings().then(s => {
    s.viewCss.text = '#text { font-size: 54px; color: rgb(67, 45, 123); }';
    return window.wmb.saveSettings(s);
  })`);
  await waitFor(() => source("getComputedStyle(document.getElementById('text')).color==='rgb(67, 45, 123)'"));
  assert.equal(await lineFits(),true,'unwrapped text with fixed CSS');
  press('Escape');
  await idle();
  await waitFor(() => source("document.body.classList.contains('empty') && !document.getElementById('text').textContent"));
  await ui("window.wmb.pluginStop()");
  win.destroy();
  const { mkdirSync, writeFileSync } = require('node:fs');
  const batch = join(profile, 'batch');
  mkdirSync(batch);
  writeFileSync(join(batch, '50-0100.en.json'), JSON.stringify({ id:'50-0100', titulo:'Test', parrafos:['1 Text'] }));
  writeFileSync(join(batch, 'bad.json'), '{');
  const open = dialog.showOpenDialog;
  try {
    const tool = label => tools.submenu.items.find(item => item.label === label).click();
    tool('Import language…');
    await waitFor(() => ui("!!document.querySelector('.import-language[open]')"));
    await ui("document.querySelector('.import-language input').value='pt-BR';document.querySelector('.import-language .accept').click()");
    await waitFor(() => ui("!document.querySelector('.import-language')"));
    dialog.showOpenDialog = async (_, options) => {
      assert.deepEqual(options.properties, ['openFile']);
      return { canceled:false, filePaths:[join(__dirname, '../fixtures/sermon.json')] };
    };
    tool('Import JSON…');
    await waitFor(() => ui("document.querySelectorAll('.list-item').length===2 && !!document.querySelector('.import-status')"));
    assert.ok(await ui("window.wmb.listSermons().then(s=>s.some(x=>x.language==='pt-br'))"));
    dialog.showOpenDialog = async (_, options) => {
      assert.deepEqual(options.properties, ['openDirectory']);
      return { canceled:false, filePaths:[batch] };
    };
    await ui("window.progressLog=[]; window.stopLog=window.wmb.onImportProgress(p=>window.progressLog.push(p.completed)); void 0");
    tool('Import folder…');
    await waitFor(() => ui("!!document.querySelector('.import-status details')"));
    assert.deepEqual(await ui('window.progressLog'), [0,1,2]);
    assert.ok(await ui("document.querySelector('.import-status').textContent.includes('bad.json')"));
    assert.equal(await ui("window.wmb.listSermons().then(s=>s.filter(x=>x.language==='en').length)"), 1);
    await ui("window.stopLog()");
    await delay(80);
    await capture('import-folder');
    console.log('Tools import language, JSON, folder, progress and partial failure OK');
  } finally {
    dialog.showOpenDialog = open;
  }
  await first();
  const projected = await visibleOutput(0);
  const before = await ui('window.wmb.getLive()');
  const prompt = dialog.showMessageBox;
  let prompts = 0;
  dialog.showMessageBox = async (parent, options) => {
    assert.equal(parent, control);
    assert.deepEqual(options.buttons,['Cancelar','Cerrar']);
    assert.equal(options.cancelId,0);
    assert.equal(options.defaultId,0);
    assert.match(options.detail,/proyección/);
    prompts++;
    return {response:0};
  };
  try {
    for (const close of [()=>control.close(),()=>app.quit(),()=>ui('window.close()')]) {
      await close();
      await delay(150);
      assert.ok(control.isVisible() && projected.isVisible());
      assert.deepEqual(await ui('window.wmb.getLive()'),before);
      assert.ok((await ui('window.wmb.history()')).length>0);
    }
    assert.equal(prompts,3);
  } finally { dialog.showMessageBox = prompt; }
  console.log('Electron smoke OK · cancelled close and quit preserve LIVE');
}
setTimeout(() => app.exit(2), 65000);
run().then(() => app.exit(0)).catch(e => { console.error(e); app.exit(1); });
