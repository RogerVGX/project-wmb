import { app, autoUpdater, BrowserWindow, dialog } from 'electron';

export function confirmClose(control: BrowserWindow, projecting: () => boolean, stop: () => void) {
  let prompting = false;
  let closing = false;

  function shutdown() {
    if (closing) return;
    closing = true;
    stop();
  }

  // Intercept app.quit before Electron starts closing windows in arbitrary order.
  // X and Alt+F4 enter through the window's close event instead.
  function request(event: Electron.Event) {
    if (closing) return;
    if (control.isDestroyed() || (!control.isVisible() && !control.isMinimized())) {
      shutdown(); // Startup cancelled or failed before the control was shown.
      return;
    }
    event.preventDefault();
    if (prompting) return;
    prompting = true;
    void dialog.showMessageBox(control, {
      type:'question', title:'Cerrar Project WMB',
      message:'¿Seguro que deseas cerrar Project WMB?',
      detail:projecting() ? 'Se detendrá la proyección en curso.' : '',
      buttons:['Cancelar','Cerrar'], defaultId:0, cancelId:0, noLink:true
    }).then(({response}) => {
      if (response !== 1 || closing) return;
      shutdown();
      app.quit();
    }).catch(error => console.error('No se pudo confirmar el cierre', error))
      .finally(() => { prompting = false; });
  }

  control.on('close', request);
  app.on('before-quit', request);
  control.once('session-end', shutdown);
  autoUpdater.once('before-quit-for-update', shutdown);
  // The installer has its own confirmation. Never race an ordinary close prompt.
  return { canQuit: () => !closing && !prompting, shutdown };
}
