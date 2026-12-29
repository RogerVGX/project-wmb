import { BrowserWindow, dialog, screen } from 'electron';
import type { DisplayInfo } from '../shared/contracts.cjs';
import { createDisplayIdentifiers } from './display-identifiers.cjs';

// A prepared window is hidden until LIVE or a manual selection. Escape keeps the target.
export function createProjection(
  control: BrowserWindow,
  options: Electron.BrowserWindowConstructorOptions,
  load: (window: BrowserWindow) => Promise<void>,
  onEnd: () => void,
  onEscape: (event: Electron.Event, input: Electron.Input) => void,
  preference: { read(): number | null; save(id: number): void }
) {
  let preferred = preference.read();
  let target: number | null = null;
  let current: BrowserWindow | null = null;
  let presenting = false;
  let manualPrimary = false;
  const identifiers = createDisplayIdentifiers();

  // Keep the operator's numbers separate from Electron's persistent display IDs.
  function orderedDisplays() {
    const primary = screen.getPrimaryDisplay().id;
    return [...screen.getAllDisplays()].sort((a,b) => Number(b.id === primary) - Number(a.id === primary));
  }

  function displays(): DisplayInfo[] {
    const primary = screen.getPrimaryDisplay().id;
    const visible = presenting && !!current && !current.isDestroyed() && current.isVisible() && !current.isMinimized();
    return orderedDisplays().map((d,index) => ({
      id: d.id, label: d.label?.trim() || `Monitor ${index+1}`, primary: d.id === primary,
      selected: d.id === target, active: d.id === target && visible
    }));
  }

  function notify() {
    if (control.isDestroyed() || control.webContents.isDestroyed()) return;
    control.webContents.send('projection:displays-changed', displays());
  }

  function release() {
    const output = current;
    current = null;
    presenting = false;
    if (output && !output.isDestroyed()) output.destroy();
  }

  function end() {
    release();
    onEnd();
    notify();
  }

  function place(display: Electron.Display, show: boolean) {
    const id = display.id;
    let output = current;
    const opening = !presenting || !output || output.isDestroyed() || !output.isVisible() || output.isMinimized() || id !== target;
    if (!output || output.isDestroyed()) {
      const win = new BrowserWindow({
        ...options, ...display.bounds, frame: false, fullscreen: true, show: false, backgroundColor: '#000000'
      });
      current = output = win;
      win.removeMenu();
      win.webContents.on('before-input-event', onEscape);
      win.webContents.on('before-input-event', (event, input) => {
        if (input.type !== 'keyDown' || input.control || input.alt || input.meta || input.shift) return;
        if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter'].includes(input.key)) return;
        event.preventDefault();
        if (input.key !== 'Enter' || !input.isAutoRepeat) control.webContents.send('projection:key', input.key);
      });
      win.once('closed', () => {
        if (current !== win) return;
        current = null;
        if (presenting) end();
      });
      // Windows can emit restore before isMinimized() reflects the new state.
      const visibilityChanged = () => setImmediate(() => {
        if (current === win && presenting) notify();
      });
      win.on('show', visibilityChanged);
      win.on('hide', visibilityChanged);
      win.on('minimize', visibilityChanged);
      win.on('restore', visibilityChanged);
      win.on('maximize', visibilityChanged);
      const failed = () => {
        // Escape can cancel a pending load after another window has already opened.
        if (current !== win) return;
        if (!presenting) { release(); return; }
        end();
        dialog.showErrorBox('Project WMB', 'Se interrumpió la proyección. Vuelve a enviar el párrafo a Live.');
      };
      win.webContents.once('render-process-gone', failed);
      void load(win).catch(failed);
    } else {
      if (output.isMinimized()) output.restore();
      if (id !== target || screen.getDisplayMatching(output.getBounds()).id !== id) {
        output.setFullScreen(false);
        output.setBounds(display.bounds);
      }
      if (!output.isFullScreen()) output.setFullScreen(true);
    }
    target = id;
    if (!show) return;
    presenting = true;
    if (!output.isVisible()) output.showInactive();
    output.moveTop();
    if (opening) notify();
  }

  function open(id: number) {
    const display = screen.getAllDisplays().find(d => d.id === id);
    if (!display) {
      prepare();
      throw new Error('Monitor no disponible. Elige otra pantalla en Configuración de visualización.');
    }
    place(display, true);
    manualPrimary = id === screen.getPrimaryDisplay().id;
    if (!manualPrimary && id !== preferred) {
      preference.save(id);
      preferred = id;
    }
  }

  function prepare() {
    identifiers.clear();
    const primary = screen.getPrimaryDisplay().id;
    const connected = screen.getAllDisplays();
    const external = connected.filter(d => d.id !== primary);
    const valid = connected.some(d => d.id === target && (manualPrimary || d.id !== primary));
    // Never move a running service when another monitor is plugged in.
    if (valid && (presenting || (manualPrimary && !external.length))) { notify(); return; }
    const next = external.find(d => d.id === preferred) ?? external[0];
    if (valid && target === next?.id) { notify(); return; }
    const wasPresenting = presenting;
    release();
    manualPrimary = false;
    target = next?.id ?? null;
    if (wasPresenting) onEnd();
    if (next) place(next, false);
    notify();
  }

  function resume() {
    if (target === null) return; // HTML-only LIVE remains available.
    const display = screen.getAllDisplays().find(d => d.id === target);
    if (!display || (!manualPrimary && display.id === screen.getPrimaryDisplay().id)) {
      prepare();
      return;
    }
    place(display, true);
  }

  function dispose() {
    identifiers.clear();
    screen.removeListener('display-added', prepare);
    screen.removeListener('display-removed', prepare);
    screen.removeListener('display-metrics-changed', prepare);
    release();
  }
  screen.on('display-added', prepare);
  screen.on('display-removed', prepare);
  screen.on('display-metrics-changed', prepare);

  return {
    get window() { return current; },
    get presenting() { return presenting; },
    identify: () => identifiers.show(orderedDisplays()),
    displays, open, end, dispose, prepare, resume
  };
}
