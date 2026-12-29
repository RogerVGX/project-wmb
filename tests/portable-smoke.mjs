// End-to-end check of the distributed executable, including the portable launcher.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as pause } from 'node:timers/promises';
import { checkWindowsIcon } from './windows-icon.mjs';

const {version} = JSON.parse(readFileSync('package.json','utf8'));
const executable = process.argv.includes('--unpacked')
  ? resolve('release','win-unpacked','Project WMB.exe')
  : resolve('release','Project-WMB-'+version+'-x64-portable.exe');
assert.ok(existsSync(executable),executable);
checkWindowsIcon(executable);
const root = mkdtempSync(join(tmpdir(),'wmb-portable-'));
const profile = join(root,'Perfil de prueba');
const file = join(profile,'wmb.sqlite');

async function waitFor(read, name, timeout=30000) {
  const deadline = Date.now()+timeout;
  while (Date.now()<deadline) {
    const value = await read();
    if (value) return value;
    await pause(100);
  }
  throw Error('Timeout: '+name);
}

async function testUi(reopened) {
  const $ = selector => document.querySelector(selector);
  const check = (value,label) => { if (!value) throw Error(label); };
  async function wait(read,label) {
    for (let i=0;i<300;i++) {
      if (read()) return;
      await new Promise(done=>setTimeout(done,50));
    }
    throw Error(label);
  }
  await wait(()=>document.querySelectorAll('.list-item').length===495,'Library UI');
  await wait(()=>$('header img.brand-icon')?.naturalWidth > 0,'WMB header icon');
  check($('header small').textContent==='Only Believe','Header subtitle');
  const api = window.wmb;
  const displays = await api.displays();
  const external = displays.find(d=>!d.primary);
  check(!displays.some(d=>d.active),'No public output during startup');
  check(displays.find(d=>d.selected)?.id===external?.id,'Safe automatic selection');
  await wait(()=>$('.output-status')?.textContent===(external ? 'PANTALLA LISTA' : 'SIN PANTALLA SECUNDARIA'),'Monitor status');
  const list = await api.listSermons();
  check(list.length===495 && list.reduce((n,s)=>n+s.paragraphs,0)===116274,'Catalog');
  const history = await api.history();
  const bookmarks = await api.bookmarks();
  check(history.length===Number(reopened) && bookmarks.length===Number(reopened),'Activity');
  if (reopened) {
    await api.identifyDisplays();
    console.log('Identified displays',displays.length);
    check(!((await api.displays()).some(d=>d.active)), 'Identifying screens cannot start projection');
    const style = await api.currentTheme();
    const prefs = await api.getSettings();
    check(style.name==='Tema de ensayo' && style.image.startsWith('data:image/png;base64,') && style.box.enabled,'Restored image theme');
    check(prefs.uiMode==='light' && prefs.themesWidth===190 && prefs.previewWidth===340,'Restored workspace settings');
    check($('.app').dataset.mode==='light' && $('.theme-tile[aria-pressed=true]')?.ariaLabel===style.name,'Restored interface and active thumbnail');
    check(history[0].text===bookmarks[0].text,'Saved selection');
    const monitor = external ?? displays.find(d => d.primary);
    check(monitor && !monitor.active, 'Startup should not project');
    if (!external) await api.openProjection(monitor.id);
    await api.setLive(bookmarks[0]);
    await wait(()=>$('.live-content p')?.textContent===bookmarks[0].text,'First presentation');
    const monitorName = (displays.indexOf(monitor)+1)+' · '+monitor.label;
    await wait(()=>$('.live-monitor')?.textContent===monitorName,'Selected monitor name in LIVE');
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}));
    await wait(()=>!$('.live-content p') && !$('.dot.green'),'End presentation');
    check(!(await api.displays()).some(d => d.active),'Projection closed');
    await api.setLive(bookmarks[0]);
    await wait(()=>$('.live-content p')?.textContent===bookmarks[0].text,'Second presentation');
    check((await api.displays()).some(d => d.id===monitor.id && d.active),'Visible projection after Escape');
    return 'Theme, image, widths, mode, bookmark and Live history retained. LIVE reopened the selected monitor after Escape.';
  }
  const hits = await api.search('resurreccion',{whole:true,exact:false,match:'all'});
  check(hits.length>0 && /resurrecci[oó]n/i.test(hits[0].text),'FTS5');
  const input = $('input[type=search]');
  $('[name=catalog]').click();
  $('[name=content]').click();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'resurreccion');
  input.dispatchEvent(new Event('input',{bubbles:true}));
  await wait(()=>$('[data-hit=paragraph]'),'FTS5 results');
  $('[data-hit=paragraph]').click();
  await wait(()=>$('.paragraph.selected') && $('.preview-card .slide-content p')?.textContent===hits[0].text,'Preview');
  check(await api.getLive()===null,'Preview must not publish');
  $('.card-actions button').click();
  await wait(()=>$('.card-actions button').textContent.includes('Guardado'),'Bookmark');
  $('.paragraph.selected').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
  await wait(()=>$('.live-content p')?.textContent===hits[0].text && $('.paragraph.on-air'),'Live');
  const reference = hits[0].title+' • '+hits[0].sermonId;
  for (const selector of ['[data-hit=paragraph] strong','.reader-heading h2','.preview-card .wmb-stage small','.live-content small']) {
    check($(selector)?.textContent===reference, 'Caption '+selector);
  }
  check((await api.getLive()).text===hits[0].text,'Live IPC');
  const theme = await api.currentTheme();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 40;
  canvas.getContext('2d').drawImage($('header img.brand-icon'),0,0,40,40);
  await api.manageThemes({type:'save',theme:{...theme,id:'test-theme',name:'Tema de ensayo',
    image:canvas.toDataURL('image/png'),box:{...theme.box,enabled:true}}});
  await api.saveSettings({...await api.getSettings(),uiMode:'light',themesWidth:190,previewWidth:340});
  return {sermons:list.length,paragraphs:116274,ftsHits:hits.length,preview:true,live:true};
}

async function session(reopened) {
  const probe = createServer();
  probe.listen(0,'127.0.0.1');
  await once(probe,'listening');
  const {port} = probe.address();
  await new Promise(done=>probe.close(done));
  const env = {...process.env, VITE_DEV_SERVER_URL:'http://127.0.0.1:1'};
  for (const key of Object.keys(env)) if (/^path$/i.test(key)) delete env[key];
  env.PATH = process.env.SystemRoot+'\\System32;'+process.env.SystemRoot;
  delete env.ELECTRON_RUN_AS_NODE;
  const started = Date.now();
  const proc = spawn(executable, ['--user-data-dir='+profile,'--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port='+port], {cwd:root,env,windowsHide:true,stdio:'ignore'});
  const exited = once(proc,'exit');
  let socket;
  let frame, electronAt, appPath;
  async function answerClose(choice, fromPage=false) {
    if (fromPage) socket.send(JSON.stringify({id:2,method:'Runtime.evaluate',params:{expression:'window.close()'}}));
    const helper = spawn('powershell.exe',['-NoProfile','-File',resolve('tests/confirm-portable.ps1'),
      '-Executable',appPath,'-Choice',choice,...(fromPage ? ['-AlreadyRequested'] : [])],{windowsHide:true,stdio:'inherit'});
    assert.equal((await once(helper,'exit'))[0],0,choice);
  }
  try {
    const page = await waitFor(async ()=>{
      if (proc.exitCode!==null) throw Error('Portable exit '+proc.exitCode);
      const pages = await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json()).catch(()=>[]);
      if (pages.length) electronAt ??= Date.now();
      const splash = pages.find(p=>p.url.includes('/splash.html'));
      if (splash) {
        const folder = join(fileURLToPath(splash.url),'..','..');
        appPath = join(folder,'Project WMB.exe');
        const marker = join(folder,'.wmb-logo');
        if (!frame && existsSync(marker) && existsSync(join(folder,'.wmb-ready'))) frame = statSync(marker).mtimeMs;
        return;
      }
      return pages.find(p=>p.type==='page' && p.url.startsWith('file:') && p.url.includes('/dist/index.html') && !p.url.includes('#projection'));
    },'packaged window',90000);
    const visible = Date.now();
    console.log('Startup (ms)', {logo:frame && Math.round(frame-started),electron:electronAt-started,control:visible-started});
    assert.ok(existsSync(file),'Expected database in the temporary profile');
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await once(socket,'open');
    let sequence = 10;
    async function evaluate(expression) {
      const id = ++sequence;
      let reply;
      socket.onmessage = e=>{const msg=JSON.parse(e.data); if (msg.id===id) reply=msg;};
      socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));
      return waitFor(()=>reply,'UI result',60000);
    }
    await waitFor(async () => {
      const ready = await evaluate("document.readyState==='complete' && !!window.wmb && !!document.querySelector('.list-item') && document.visibilityState==='visible'");
      return ready.result?.result?.value;
    },'renderer startup');
    if (!process.argv.includes('--unpacked')) {
      assert.ok(frame && frame<=electronAt, 'Portable must display the logo before Electron and hand it off');
    }
    assert.ok(visible-(frame ?? electronAt)>=14000,'Both splash holds must complete');
    const reply = await evaluate('('+testUi.toString()+')('+reopened+')');
    assert.ok(!reply.error && !reply.result?.exceptionDetails,JSON.stringify(reply));
    console.log(reply.result.result.value);
    if (reopened) {
      await answerClose('Cancelar');
      const live = await evaluate('Promise.all([window.wmb.getLive(),window.wmb.displays()]).then(([slide,ds])=>!!slide && ds.some(d=>d.active))');
      assert.equal(live.result.result.value,true,'Native Cancelar preserves LIVE and the secondary window');
    }
  } finally {
    if (socket?.readyState===1) {
      await answerClose('Cerrar',!reopened);
      socket.close();
    }
    await waitFor(()=>proc.exitCode!==null,'portable exit',30000);
    assert.equal((await exited)[0],0);
    console.log('Confirmed clean shutdown',reopened ? 'with active projection after Cancelar' : 'without secondary window');
  }
}

try {
  await session(false);
  const db = new DatabaseSync(file,{readOnly:true});
  try {
    const count=db.prepare("SELECT count(*) n FROM paragraph_fts WHERE paragraph_fts MATCH 'resurreccion'").get().n;
    assert.ok(count>0);
    console.log('SQLite FTS5 matches',count);
  } finally { db.close(); }
  await session(true);
} finally {
  rmSync(root,{recursive:true,force:true,maxRetries:5});
}
