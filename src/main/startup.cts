import { app, BrowserWindow, ipcMain } from 'electron';
import { statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';

// Only the single-file launcher creates this marker in its private extraction directory.
// Its timestamp is taken after Windows paints the same logo, before extracting Electron.
function logoElapsed() {
  if (!app.isPackaged || process.env.WMB_PORTABLE_SPLASH !== '1') return 0;
  const dir = join(process.resourcesPath, '..');
  try {
    const start = statSync(join(dir,'.wmb-logo')).mtimeMs;
    writeFileSync(join(dir,'.wmb-ready'), '', {flag:'wx'});
    return Math.max(0,Math.floor(Date.now()-start));
  } catch { return 0; }
}

export async function showSplash(assets: string) {
  const splash = new BrowserWindow({
    width:620, height:346, center:true, frame:false, transparent:true, show:false,
    resizable:false, skipTaskbar:true, maximizable:false, minimizable:false,
    icon:join(assets, 'wmb.ico'), backgroundColor:'#00000000',
    webPreferences:{ sandbox:true, contextIsolation:true, nodeIntegration:false, backgroundThrottling:false }
  });
  splash.removeMenu();
  const quit = () => app.quit();
  splash.once('closed',quit);
  app.once('before-quit',()=>splash.removeListener('closed',quit));
  const version = app.isPackaged ? app.getVersion() : require('../../package.json').version;
  await Promise.all([
    once(splash,'ready-to-show'),
    splash.loadFile(join(assets,'splash.html'), {query:{v:version}})
  ]);
  splash.show();
  await splash.webContents.executeJavaScript('window.firstFrame()');
  await splash.webContents.executeJavaScript('window.startSplash(' + logoElapsed() + ')');

  return (control: BrowserWindow) => {
    const loaded = new Promise<void>(resolve => {
      function ready(event: Electron.IpcMainEvent) {
        if (event.sender !== control.webContents) return;
        cleanup();
        resolve();
      }
      function cleanup() { ipcMain.removeListener('control:ready',ready); }
      ipcMain.on('control:ready',ready);
      control.once('closed',cleanup);
    });
    // The renderer owns the timeline. A slow seed copy cannot stop the CSS animations,
    // and neither an early control:ready nor a fixed watchdog can shorten either hold.
    void Promise.all([loaded, splash.webContents.executeJavaScript('window.splashFinished')]).then(()=>{
      if (control.isDestroyed() || splash.isDestroyed()) return;
      splash.removeListener('closed',quit);
      control.maximize();
      control.show();
      splash.destroy();
    }).catch(error=>{
      if (!splash.isDestroyed()) {
        console.error(error);
        app.quit();
      }
    });
  };
}
