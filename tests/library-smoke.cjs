// Run after npm run build with electron tests/library-smoke.cjs <path to wmb.sqlite>
const { app, BrowserWindow } = require('electron');
const { DatabaseSync, backup } = require('node:sqlite');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { mkdtempSync, unlinkSync, existsSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { setTimeout: pause } = require('node:timers/promises');
const profile = mkdtempSync(join(tmpdir(), 'wmb-library-'));
app.setPath('userData', profile);
delete process.env.VITE_DEV_SERVER_URL;

async function run() {
  const input = new DatabaseSync(process.argv[2], {readOnly:true});
  const path = join(profile,'wmb.sqlite');
  try { await backup(input, path); } finally { input.close(); }
  const copy = new DatabaseSync(path);
  copy.exec('DELETE FROM app_settings');
  copy.close();
  app.on('browser-window-created', (_, win) => {
    win.webContents.setBackgroundThrottling(false);
    win.hide();
    win.webContents.on('console-message', details => {
      if (details.level === 'error') console.error(details.message);
    });
  });
  require('../dist-electron/main/index.cjs');
  await app.whenReady();
  for (let i=0; i<600 && !BrowserWindow.getAllWindows().some(w=>w.webContents.getURL().includes('/dist/index.html') && w.isVisible()); i++) await pause(50);
  const win = BrowserWindow.getAllWindows().find(w=>w.isVisible() && !w.webContents.getURL().includes('#projection'));
  const ui = code => win.webContents.executeJavaScript(code);
  for (let i=0; i<200 && !await ui("!!document.querySelector('.list-item')"); i++) await pause(25);
  assert.equal(await ui("document.querySelectorAll('.list-item').length"),495);
  console.log("Library ready");
  const metrics = await ui('('+measure.toString()+')()');
  console.log(metrics);
  win.unmaximize();
  win.setContentSize(900,600);
  await ui("document.querySelector('[name=catalog]').click();document.querySelector('[name=exact]').click();document.querySelector('.filters input').blur()");
  const resized = () => ui("innerWidth===900 && document.querySelector('.reader').clientWidth>300 && document.querySelector('.themes-pane').getBoundingClientRect().right<=innerWidth+1");
  for (let i=0;i<50 && !await resized();i++) await pause(50);
  assert.ok(await resized(),'All four columns fit after the resize event');
  await ui('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  if (process.env.WMB_TEST_CAPTURE === '1') {
    const shot = await win.webContents.capturePage();
    require('node:fs').writeFileSync(join(__dirname,'../dist/library.png'), shot.toPNG());
  }
  assert.ok(await ui("(() => { const list=document.querySelector('.paragraph-list').getBoundingClientRect(), row=document.querySelector('.paragraph.selected').getBoundingClientRect(); return row.bottom>list.top && row.top<list.bottom; })()"),'Preview visible after resize');
  assert.ok(await ui("document.querySelector('.sidebar-list').clientHeight>55 && document.querySelector('aside').scrollWidth<=document.querySelector('aside').clientWidth"),'Library usable at minimum size');
}

async function measure() {
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const check = (ok,name) => { if(!ok) throw Error(name); };
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  async function time(action, done) {
    await tick();
    const start = performance.now();
    action();
    while(!done()) {
      if (performance.now()-start>6000) throw Error('Timeout '+done);
      await tick();
    }
    document.body.getBoundingClientRect();
    return Math.round(performance.now()-start);
  }
  function type(text) {
    const input = $('input[type=search]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,text);
    input.dispatchEvent(new Event('input',{ bubbles:true }));
  }
  const result = {};
  const books = await window.wmb.listSermons();
  check(books.reduce((sum,b)=>sum+b.paragraphs,0)===116274,'Unexpected paragraph count');
  const open = code => all('.list-item').find(el=>el.textContent.includes(code)).click();
  result.open642 = await time(()=>open('63-0728'),()=>all('.paragraph').length===642);
  const arrows = [];
  for (let i=1; i<=30; i++) {
    arrows.push(await time(()=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true})),
      ()=>$('.paragraph.selected')===document.querySelectorAll('.paragraph')[i]));
  }
  arrows.sort((a,b)=>a-b);
  result.arrowMedian=arrows[15];
  result.arrowP95=arrows[28];
  check($('[name=catalog]').checked,'Default title and date search');
  result.code = await time(()=>type('631229e'),()=>$('.list-item')?.textContent.includes('63-1229E'));
  check($('.list-item').dataset.hit==='code','Code indicator');
  check(!window.document.querySelector('[name=content]').checked,'Content must start disabled');
  result.title = await time(()=>type('apocalipsis capitulo cuatro'),()=>all('.list-item').length===3 && all('.list-item').every(el=>el.textContent.includes('Capítulo Cuatro')));
  await time(()=>open('61-0101'),()=>all('.paragraph').length===318);
  await time(()=>type('51-0503'),()=>$('.list-item')?.textContent.includes('51-0503'));
  await time(()=>$('[name=content]').click(),()=>$('[name=content]').checked);
  result.combined = await time(()=>type('Jesús'),()=>!!$('[data-hit=paragraph]'));
  check($('.list-item').dataset.hit==='title','Titles first');
  await time(()=>$('[name=catalog]').click(),()=>$('.list-item')?.dataset.hit==='paragraph');
  const hit = $('.list-item');
  await time(()=>hit.click(),()=>$('.reader-heading h2').textContent===hit.querySelector('strong').textContent);
  await time(()=>$('input[name=match]:not(:checked)').click(),()=>all('input[name=match]')[1].checked);
  await time(()=>all('.tabs button')[1].click(),()=>!!$('.tabs button:nth-child(2).active')&&!$('[data-hit]'));
  await time(()=>all('.tabs button')[2].click(),()=>!!$('.tabs button:nth-child(3).active')&&!$('[data-hit]'));
  await time(()=>all('.tabs button')[0].click(),()=>!!$('[data-hit=paragraph]'));
  check(!$('[name=catalog]').checked && $('[name=content]').checked,'Sources after navigation');
  check(all('input[name=match]')[1].checked,'Keep any word after switching tabs');
  await time(()=>all('input[name=match]')[0].click(),()=>all('input[name=match]')[0].checked);
  result.content = await time(()=>type('Espíritu Santo'),()=>!!$('[data-hit=paragraph]') && !$('.sidebar-list h2').textContent.includes('Buscando'));
  result.partial = await time(()=>{ $('[name=whole]').click(); type('zzsincoincidencia'); },()=>$('.sidebar-list .empty')?.textContent.includes('Sin resultados'));
  result.partialWarm = await time(()=>type('zzsincoincidencia2'),()=>$('.sidebar-list .empty')?.textContent.includes('Sin resultados'));
  result.exact = await time(()=>{ $('[name=exact]').click(); type('Conmovedor el mensaje que el Hermano Pearry'); },()=>$('.list-item')?.textContent.includes('65-1212'));
  await time(()=>$('[name=content]').click(),()=>!!$('.sidebar-list .empty')&&!$('.list-item'));
  check($('[name=exact]').checked && !$('[name=whole]').checked,'Options preserved');
  await time(()=>type('63-1229E'),()=>$('input[type=search]').value==='63-1229E');
  return result;
}
setTimeout(()=>app.exit(2),45000);
app.on('will-quit', () => {
  const cache = join(profile,'wmb.sqlite.search-cache');
  if (existsSync(cache)) unlinkSync(cache);
  try { unlinkSync(join(profile,'wmb.sqlite')); } catch (err) { console.error(err.message); }
});
run().then(()=>app.exit(0)).catch(err=>{console.error(err);app.exit(1);});
