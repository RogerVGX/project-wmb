import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { setImmediate as tick } from 'node:timers/promises';
import test from 'node:test';

const require = createRequire(import.meta.url);

function setup(t) {
  const control = Object.assign(new EventEmitter(), {isDestroyed:()=>false, isVisible:()=>true});
  const app = new EventEmitter(), autoUpdater = new EventEmitter();
  const prompts = [], actions = [];
  const dialog = { showMessageBox(parent, options) {
    const {promise,resolve} = Promise.withResolvers();
    prompts.push({parent,options,resolve});
    return promise;
  }};
  const id = require.resolve('electron');
  const original = require.cache[id];
  require.cache[id] = {loaded:true,exports:{app,autoUpdater,dialog}};
  t.after(()=>{
    delete require.cache[require.resolve('../dist-electron/main/confirm-close.cjs')];
    if (original) require.cache[id]=original;
    else delete require.cache[id];
  });
  function blocked(target, event) {
    let prevented = false;
    target.emit(event,{preventDefault(){prevented=true;}});
    return prevented;
  }
  const close = () => blocked(control,'close');
  const quit = () => blocked(app,'before-quit');
  app.quit = () => { if (!quit() && !close()) actions.push('quit'); };
  const {confirmClose} = require('../dist-electron/main/confirm-close.cjs');
  confirmClose(control,()=>true,()=>actions.push('dispose'));
  return {control,autoUpdater,prompts,actions,close,quit};
}

test('concurrent close and quit prompt once, Cancel preserves LIVE, confirmation disposes before quit', async t => {
  const s=setup(t);
  assert.ok(s.close() && s.quit());
  assert.equal(s.prompts.length,1);
  assert.equal(s.prompts[0].parent,s.control);
  assert.equal(s.prompts[0].options.defaultId,0);
  s.prompts[0].resolve({response:0});
  await tick();
  assert.deepEqual(s.actions,[]);
  assert.ok(s.quit());
  s.prompts[1].resolve({response:1});
  await tick();
  assert.deepEqual(s.actions,['dispose','quit']);
  assert.equal(s.prompts.length,2);
});

for (const event of ['session-end','before-quit-for-update']) {
  test(event+' bypasses the confirmation', t=>{
    const s=setup(t);
    (event==='session-end'?s.control:s.autoUpdater).emit(event);
    assert.ok(!s.close() && !s.quit());
    assert.deepEqual(s.actions,['dispose']);
    assert.equal(s.prompts.length,0);
  });
}
