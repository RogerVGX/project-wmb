import { app, dialog } from 'electron';
import { join } from 'node:path';
import { showSplash } from './startup.cjs';

app.commandLine.appendSwitch('lang', 'en-US');
if (process.platform === 'win32') app.setAppUserModelId('org.projectwmb.desktop');
if (app.isPackaged) {
  const profile = app.commandLine.getSwitchValue('user-data-dir') || join(app.getPath('appData'), 'project-wmb');
  app.setPath('userData', profile);
}

let quitting = false;
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => app.quit());
app.whenReady().then(async () => {
  const assets = app.isPackaged ? process.resourcesPath : join(__dirname,'../../assets');
  const attach = await showSplash(assets);
  if (quitting) return;
  // Delay even module evaluation (SQLite, search worker and plugin) until the logo has painted.
  const { startControl } = await import('./application.cjs');
  if (!quitting) startControl(join(assets,'wmb.ico'),attach);
}).catch(error => {
  if (quitting) return;
  dialog.showErrorBox('Project WMB', 'No se pudo iniciar la aplicación.\n' + String(error));
  app.quit();
});
