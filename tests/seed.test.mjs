import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const {ensureLibrary} = require('../dist-electron/main/seed.cjs');

test('packaged app keeps the portable profile in roaming AppData and honors an isolated test profile', t => {
  const electron = require.resolve('electron');
  const main = require.resolve('../dist-electron/main/index.cjs');
  const previous = require.cache[electron];
  t.after(() => {
    delete require.cache[main];
    if (previous) require.cache[electron] = previous;
    else delete require.cache[electron];
  });
  const roaming = join(tmpdir(), 'AppData', 'Roaming');
  for (const override of ['',join(tmpdir(),'Perfil de prueba')]) {
    let userData;
    const app = Object.assign(new EventEmitter(), {
      isPackaged:true,
      commandLine:{appendSwitch(){},getSwitchValue:key=>key==='user-data-dir' ? override : ''},
      setAppUserModelId:id=>assert.equal(id,'org.projectwmb.desktop'),
      getPath:key=>{ assert.equal(key,'appData'); return roaming; },
      setPath:(key,path)=>{ assert.equal(key,'userData'); userData=path; },
      whenReady:()=>new Promise(()=>{}) // Stop before any windows open.
    });
    require.cache[electron] = {loaded:true,exports:{app}};
    delete require.cache[main];
    require(main);
    assert.equal(userData,override || join(roaming,'project-wmb'));
  }
});

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(),'wmb-seed-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const profile = join(dir,'perfil con espacios');
  const resources = join(dir,'resources');
  mkdirSync(join(resources,'seed'),{recursive:true});
  return {profile,resources,source:join(resources,'seed','wmb.sqlite'),target:join(profile,'wmb.sqlite')};
}

test('seed is copied once and independent from the resource and subsequent releases', t => {
  const {profile,resources,source,target} = setup(t);
  writeFileSync(source,'original');
  assert.equal(ensureLibrary(profile,resources),target);
  assert.equal(readFileSync(target,'utf8'),'original');
  writeFileSync(target,'user library');
  assert.equal(readFileSync(source,'utf8'),'original');
  writeFileSync(source,'new release');
  assert.equal(ensureLibrary(profile,resources),target);
  assert.equal(readFileSync(target,'utf8'),'user library');
  assert.deepEqual(readdirSync(profile),['wmb.sqlite']);
});

test('missing seed cannot create an empty database or interfere with an existing profile', t => {
  const {profile,resources,target} = setup(t);
  assert.throws(()=>ensureLibrary(profile,resources),{code:'ENOENT'});
  assert.equal(existsSync(target),false);
  writeFileSync(target,'existing');
  assert.equal(ensureLibrary(profile,resources),target);
  assert.equal(readFileSync(target,'utf8'),'existing');
});
