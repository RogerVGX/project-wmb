import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtempSync, rmSync, writeFileSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const require = createRequire(import.meta.url);
const {openDatabase} = require('../dist-electron/main/database.cjs');
const {ThemeStore,exportThemes,themeFilename,validateTheme} = require('../dist-electron/main/theme-store.cjs');
const {initialThemes} = require('../dist-electron/shared/themes.cjs');
const {readSettings,writeSettings} = require('../dist-electron/main/settings.cjs');
const {columns,minimum} = require('../dist-electron/shared/columns.cjs');

test('the three dividers leave usable reading space and restore widths after resize',()=>{
  const preferred={sidebarWidth:350,previewWidth:450,themesWidth:200};
  for (const w of [900,1024,1280,1440,1920]) {
    for (const collapsed of [false,true]) {
      const {widths,max}=columns(preferred,collapsed,w);
      for(const key of Object.keys(minimum)) {
        if(collapsed && key==='sidebarWidth') continue;
        assert.ok(widths[key]>=minimum[key] && widths[key]<=max(key));
        const areas={...widths,[key]:max(key)};
        assert.ok(w-(collapsed?48:55)-(collapsed?0:areas.sidebarWidth)-areas.previewWidth-areas.themesWidth>=306);
      }
    }
  }
  assert.deepEqual(columns(preferred,false,1440).widths,preferred);
});

test('UI mode, widths and projection themes persist separately in legacy profiles', t => {
  const db = openDatabase(':memory:');
  t.after(()=>db.close());
  const {uiMode,previewWidth,themesWidth,...legacy} = readSettings(db);
  legacy.theme = 'night-blue';
  db.prepare('INSERT INTO app_settings VALUES (?,?)').run('settings',JSON.stringify(legacy));
  const prefs = readSettings(db);
  assert.equal(prefs.uiMode,'dark');
  const library = new ThemeStore(db,prefs.theme);
  assert.equal(library.current.id,legacy.theme);
  const edited = structuredClone(library.current);
  Object.assign(edited,{name:'Cielo',tags:'azul',scale:8.5,italic:true,extra:'Texto',wrap:'balance',transition:'fade'});
  Object.assign(edited.border,{enabled:true,texture:'metal',width:9});
  library.save(edited);
  const next = {...prefs,uiMode:'light',previewWidth:438,themesWidth:191};
  writeSettings(db,next);
  assert.deepEqual(readSettings(db),next);
  assert.deepEqual(new ThemeStore(db,'light').current,edited);
  assert.throws(()=>writeSettings(db,{...next,previewWidth:18}));
  assert.throws(()=>writeSettings(db,{...next,uiMode:'auto'}));
  assert.throws(()=>library.remove(library.book.themes.map(t=>t.id)));
  assert.equal(library.remove([edited.id]).active,'dark');
  assert.deepEqual(readSettings(db),next);
});

test('self-contained theme files round trip, isolate errors and never overwrite a batch export', async t=>{
  const folder = mkdtempSync(join(tmpdir(),'wmb-themes-'));
  const db = openDatabase(':memory:');
  t.after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
  const items = initialThemes().themes.slice(0,2);
  const library = new ThemeStore(db,'dark');
  library.remove(items.map(t=>t.id));
  items[0].name='../Noche';
  const image = (await import('node:fs')).readFileSync('assets/wmb.png').toString('base64');
  items[0].image = 'data:image/png;base64,'+image;
  for (let n=0;n<2;n++) assert.deepEqual((await exportThemes(folder,items)).errors,[]);
  assert.equal(readdirSync(folder).length,4);
  const broken=join(folder,'broken.json');
  writeFileSync(broken,'{}');
  const paths = items.map(item=>join(folder,themeFilename(item)));
  const before = library.book.active;
  const batch = await library.importFiles([broken,...paths],false);
  assert.equal(batch.errors.length,1);
  assert.equal(library.book.active,before);
  const count = library.book.themes.length;
  await library.importFiles(paths.slice(0,1),true);
  assert.equal(library.book.themes.length,count);
  assert.deepEqual(library.current,items[0]);
  library.save({...items[0],name:'Edición local'});
  await library.importFiles(paths,true);
  await library.importFiles(paths.slice(0,1),true);
  assert.equal(library.book.themes.length,count+1);
  assert.equal(library.book.themes.find(t=>t.id===items[0].id).name,'Edición local');
  assert.notEqual(library.current.id,items[0].id);
  assert.equal(new ThemeStore(db,'dark').current.image,items[0].image);
  for (const bad of [{image:'file:///secret'},{fit:'css'},{color:'red;'},{scale:Infinity},{box:{}}])
    assert.throws(()=>validateTheme({...items[0],...bad}));
});

test('invalid profile themes do not prevent startup or discard valid entries',t=>{
  const db = openDatabase(':memory:');
  t.after(()=>db.close());
  const write=db.prepare('INSERT OR REPLACE INTO app_settings VALUES (?,?)');
  write.run('public-themes','[');
  assert.equal(new ThemeStore(db,'light').current.id,'light');
  write.run('public-themes',JSON.stringify([null,initialThemes().themes[1],{}]));
  assert.equal(new ThemeStore(db,'dark').current.id,'dawn');
});
