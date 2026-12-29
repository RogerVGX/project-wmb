import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { setImmediate as tick } from 'node:timers/promises';
import test from 'node:test';

const require = createRequire(import.meta.url);

function setup(t) {
  const renderer = Promise.withResolvers();
  const cycle = Promise.withResolvers();
  const ipcMain = new EventEmitter();
  let splash;
  let quit = false;
  class Window extends EventEmitter {
    visible = false;
    webContents = {
      executeJavaScript(code) {
        if (code === 'window.firstFrame()') return renderer.promise;
        if (code === 'window.splashFinished') return cycle.promise;
        assert.equal(code,'window.startSplash(0)');
      }
    };
    loadFile() { splash = this; this.emit('ready-to-show'); return Promise.resolve(); }
    removeMenu() {}
    maximize() { this.maximized = true; }
    show() { this.visible = true; }
    isDestroyed() { return !!this.closed; }
    destroy() { this.closed=true; this.emit('closed'); }
  }
  const id = require.resolve('electron');
  const previous = require.cache[id];
  const app = Object.assign(new EventEmitter(),{quit:()=>{quit=true;}});
  require.cache[id] = {loaded:true,exports:{BrowserWindow:Window,ipcMain,app}};
  t.after(()=>{
    delete require.cache[require.resolve('../dist-electron/main/startup.cjs')];
    if (previous) require.cache[id]=previous;
    else delete require.cache[id];
  });
  const {showSplash} = require('../dist-electron/main/startup.cjs');
  const control = new Window();
  const ready = (sender=control.webContents)=>ipcMain.emit('control:ready',{sender});
  const attaching = showSplash('assets').then(attach=>attach(control));
  return {splash,control,renderer,cycle,attaching,ipcMain,ready,quit:()=>quit};
}

test('startup defers the library until first paint and keeps an early control hidden', async t=>{
  const s=setup(t);
  await tick();
  assert.ok(s.splash.visible);
  assert.equal(s.ipcMain.listenerCount('control:ready'),0);
  s.renderer.resolve();
  await s.attaching;
  s.ready();
  await tick();
  assert.ok(!s.control.visible && !s.splash.isDestroyed());
  s.cycle.resolve();
  await tick();
  assert.ok(s.control.visible && s.control.maximized && s.splash.isDestroyed() && !s.quit());
});

test('a finished splash waits for the actual control if the library is slow', async t=>{
  const s=setup(t);
  s.renderer.resolve();
  await s.attaching;
  s.cycle.resolve();
  s.ready(s.splash.webContents);
  await tick();
  assert.ok(!s.control.visible && !s.splash.isDestroyed());
  s.ready();
  await tick();
  assert.ok(s.control.visible && !s.quit());
  assert.equal(s.ipcMain.listenerCount('control:ready'),0);
});

test('closing the startup window quits without ever revealing the control', async t=>{
  const s=setup(t);
  s.renderer.resolve();
  await s.attaching;
  s.splash.destroy();
  s.ready();
  s.cycle.resolve();
  await tick();
  assert.ok(s.quit() && !s.control.visible);
});
