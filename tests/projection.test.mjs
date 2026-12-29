import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import test from 'node:test';
import { openDatabase } from '../dist-electron/main/database.cjs';
import { displayPreference, defaultSettings, writeSettings } from '../dist-electron/main/settings.cjs';

const require = createRequire(import.meta.url);

// Simulate a projector to the left of the laptop, without opening it in a live venue.
const primary = {id: 10, bounds: {x: 0, y: 0, width: 1440, height: 900}};
const secondary = {id: 20, bounds: {x: -1920, y: 0, width: 1920, height: 1080}};
const other = {id: 30, bounds: {x: 1440, y: 0, width: 1280, height: 720}};
class Window extends EventEmitter {
  static indicators = [];
  webContents = new EventEmitter();
  constructor({x,y,width,height,fullscreen,show}) {
    super();
    this.bounds = {x,y,width,height};
    this.fullscreen = fullscreen;
    this.visible = show;
  }
  getBounds() { return this.bounds; }
  setBounds(bounds) { assert.ok(!this.fullscreen); this.bounds = bounds; }
  setFullScreen(value) { this.fullscreen = value; }
  isFullScreen() { return this.fullscreen; }
  isMinimized() { return false; }
  isVisible() { return this.visible; }
  showInactive() { this.visible = true; }
  removeMenu() {}
  setAlwaysOnTop() {}
  setIgnoreMouseEvents(ignore) { this.ignoresClicks = ignore; }
  async loadURL(url) {
    this.page = decodeURIComponent(url);
    Window.indicators.push(this);
  }
  moveTop() {}
  isDestroyed() { return !!this.destroyed; }
  destroy() { this.visible = false; this.destroyed = true; }
}

function setup(t, monitors, saved = null) {
  const db = openDatabase(':memory:');
  t.after(()=>db.close());
  const preference = displayPreference(db);
  if (saved !== null) preference.save(saved);
  const screen = Object.assign(new EventEmitter(), {
    getPrimaryDisplay: () => primary,
    getAllDisplays: () => monitors,
    getDisplayMatching: bounds => monitors.find(d => d.bounds.x === bounds.x)
  });
  const id = require.resolve('electron');
  const original = require.cache[id];
  require.cache[id] = { loaded: true, exports: { BrowserWindow: Window, screen } };
  t.after(() => {
    delete require.cache[require.resolve('../dist-electron/main/projection.cjs')];
    if (original) require.cache[id] = original;
    else delete require.cache[id];
  });
  const { createProjection } = require('../dist-electron/main/projection.cjs');
  let ended = 0;
  const changes = [];
  const control = {isDestroyed:()=>false,webContents:{isDestroyed:()=>false,send:(channel,data)=>changes.push({channel,data})}};
  const output = createProjection(control, {}, async () => {}, () => ended++, () => output.end(),preference);
  output.prepare();
  t.after(()=>output.dispose());
  return {output,screen,db,changes,ended:()=>ended};
}

test('identification follows picker order, stays within negative display bounds and leaves LIVE untouched', async t=>{
  const monitors = [secondary,primary];
  const {output,screen,ended} = setup(t,monitors);
  output.resume();
  const live = output.window;
  const displays = output.displays();
  assert.deepEqual(displays.map(d=>d.id),[primary.id,secondary.id]);
  Window.indicators = [];
  await output.identify();
  await output.identify();
  assert.equal(Window.indicators.length,2);
  for (const [index,win] of Window.indicators.entries()) {
    const {x,y,width,height}=win.getBounds();
    const bounds = monitors.find(d=>d.id===displays[index].id).bounds;
    assert.ok(x>=bounds.x && x+width<=bounds.x+bounds.width);
    assert.ok(y>=bounds.y && y+height<=bounds.y+bounds.height);
    assert.ok(win.isVisible() && win.ignoresClicks);
    assert.ok(win.page.includes('<strong>'+(index+1)+'</strong>'));
  }
  assert.deepEqual(output.displays(),displays);
  screen.emit('display-metrics-changed',{},secondary,['bounds']);
  assert.ok(Window.indicators.every(win=>win.isDestroyed()));
  assert.equal(output.window,live);
  assert.equal(ended(),0);
});

test('startup preloads the first external display without making it visible or clearing LIVE', t=>{
  const {output,ended}=setup(t,[secondary,primary,other]);
  const prepared=output.window;
  assert.deepEqual(prepared.getBounds(),secondary.bounds);
  assert.equal(prepared.isVisible(),false);
  assert.ok(!output.displays().some(d=>d.active));
  assert.equal(output.displays().find(d=>d.selected).id,secondary.id);
  output.resume();
  assert.equal(output.window,prepared);
  assert.ok(prepared.isVisible() && prepared.isFullScreen());
  assert.equal(ended(),0);
});

test('saved external choice wins, survives settings saves and is not replaced by a manual laptop session', t=>{
  const {output,db}=setup(t,[primary,secondary,other],other.id);
  assert.deepEqual(output.window.getBounds(),other.bounds);
  output.open(secondary.id);
  output.open(primary.id);
  writeSettings(db,defaultSettings());
  assert.equal(displayPreference(db).read(),secondary.id);
});

test('missing preference falls back, reconnect prefers it when idle and never steals a running show', t=>{
  const monitors=[primary,secondary];
  const {output,screen,db,ended}=setup(t,monitors,other.id);
  assert.deepEqual(output.window.getBounds(),secondary.bounds);
  assert.equal(displayPreference(db).read(),other.id);
  monitors.push(other);
  screen.emit('display-added',{},other);
  assert.deepEqual(output.window.getBounds(),other.bounds);
  output.resume();
  monitors.pop();
  screen.emit('display-removed',{},other);
  assert.equal(ended(),1);
  assert.deepEqual(output.window.getBounds(),secondary.bounds);
  assert.equal(output.window.isVisible(),false);
  output.resume();
  const active=output.window;
  monitors.push(other);
  screen.emit('display-added',{},other);
  assert.equal(output.window,active);
  assert.deepEqual(active.getBounds(),secondary.bounds);
  assert.equal(ended(),1);
});

test('one monitor is safe, hot plug prepares it, unplug after Escape clears the target', t=>{
  const monitors=[primary];
  const {output,screen,changes,ended}=setup(t,monitors,primary.id);
  output.resume();
  assert.equal(output.window, null);
  assert.ok(!output.displays().some(d=>d.selected || d.active));
  monitors.push(secondary);
  screen.emit('display-added',{},secondary);
  assert.equal(changes.at(-1).channel,'projection:displays-changed');
  assert.ok(changes.at(-1).data.some(d=>d.selected && !d.active));
  output.resume();
  output.end();
  monitors.pop();
  screen.emit('display-removed',{},secondary);
  output.resume();
  assert.equal(output.window,null);
  assert.equal(ended(),1);
  assert.equal(changes.at(-1).data.length,1);
  output.dispose();
  assert.equal(screen.listenerCount('display-added'),0);
  assert.equal(screen.listenerCount('display-removed'),0);
});

test('an external output that becomes the primary display is never used automatically',t=>{
  const {output,screen,ended}=setup(t,[primary,secondary],secondary.id);
  output.resume();
  const previous=output.window;
  screen.getPrimaryDisplay=()=>secondary;
  screen.emit('display-metrics-changed',{},secondary,['bounds']);
  assert.ok(previous.isDestroyed());
  assert.equal(ended(),1);
  assert.equal(output.displays().some(d=>d.active),false);
  assert.equal(output.displays().find(d=>d.selected).id,primary.id);
  assert.equal(output.window.isVisible(),false);
});

test('LIVE returns to the chosen display after Escape and never falls back to the laptop', t => {
  const monitors = [primary, secondary];
  const {output,screen,ended} = setup(t,monitors);
  output.open(primary.id);
  const first = output.window;
  output.open(secondary.id);
  assert.equal(output.window, first);
  assert.ok(first.isVisible() && first.isFullScreen());
  assert.deepEqual(first.getBounds(), secondary.bounds);
  output.end();
  assert.equal(ended(), 1);
  output.resume();
  first.emit('closed');
  assert.equal(ended(), 1, 'late close must not clear the new LIVE');
  assert.notEqual(output.window, first);
  assert.deepEqual(output.window.getBounds(), secondary.bounds);
  assert.equal(output.displays().find(d => d.active).id, secondary.id);
  monitors.pop();
  screen.emit('display-removed', {}, secondary);
  assert.equal(ended(), 2);
  assert.doesNotThrow(() => output.resume());
  assert.equal(output.window, null);
  output.open(primary.id);
  assert.deepEqual(output.window.getBounds(), primary.bounds);
});
