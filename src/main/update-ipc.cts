import { app, dialog, shell, type BrowserWindow } from 'electron';
import type { UpdateProgress } from '../shared/contracts.cjs';
import type { confirmClose } from './confirm-close.cjs';
import type { UpdateRelease } from './update-checker.js';
import { repository, UpdateError } from './update-assets.cjs';
import { downloadInstaller, verifyForInstall, type DownloadedInstaller } from './update-download.cjs';

// The Help menu stays usable even when the initial automatic check was offline.
export function openLatestRelease() {
  void shell.openExternal('https://github.com/' + repository + '/releases/latest').catch(() => {});
}

export function registerUpdateCheck(
  control: BrowserWindow, importing: () => boolean, closing: ReturnType<typeof confirmClose>
) {
  const contents = control.webContents;
  let check: Promise<UpdateRelease | null> | undefined;
  let release: UpdateRelease | null = null;
  let state: UpdateProgress | undefined;
  let controller: AbortController | undefined;
  let work: Promise<void> | undefined;
  let staged: DownloadedInstaller | undefined;
  let disposed = false;

  function publish(progress: UpdateProgress) {
    state = progress;
    if (!disposed && !contents.isDestroyed()) contents.send('updates:progress', progress);
  }

  // One request per control window. Restore progress on reload without exposing
  // asset URLs, hashes or local file paths to the renderer.
  contents.ipc.handle('updates:check', async event => {
    if (event.senderFrame !== contents.mainFrame) return null;
    check ??= import('./update-checker.js')
      .then(({ getUpdateRelease }) => getUpdateRelease(app.getVersion()))
      .catch(() => null);
    release = await check;
    if (!release || disposed) return null;
    const supported = process.platform === 'win32' && process.arch === 'x64' && release.installer;
    publish(state ?? { phase: supported ? 'available' : 'manual' });
    return release.update;
  });

  async function download() {
    if (!release?.installer || !state || !['available', 'cancelled', 'error'].includes(state.phase)) return;
    const abort = controller = new AbortController();
    try {
      const result = await downloadInstaller(release.installer, app.getPath('temp'), abort.signal, publish);
      if (abort.signal.aborted) {
        await result.discard();
        publish({ phase: 'cancelled' });
        return;
      }
      staged = result;
      publish({ phase: 'ready', verified: result.verified });
    } catch (error) {
      if (abort.signal.aborted) publish({ phase: 'cancelled' });
      else publish({ phase: 'error', message: error instanceof UpdateError ? error.message :
        'No se pudo descargar el instalador. Comprueba la conexión y el espacio disponible.' });
    } finally {
      controller = undefined;
    }
  }

  async function install() {
    if (!staged || !release || state?.phase !== 'ready') return;
    const file = staged;
    const ready = (message?: string) => publish({ phase: 'ready', verified: file.verified, message });
    const busy = 'Espera a que termine la importación para instalar.';
    if (importing()) return ready(busy);
    if (!closing.canQuit()) return;
    publish({ phase: 'installing' });
    try {
      const answer = await dialog.showMessageBox(control, {
        type: 'question', title: 'Actualizar Project WMB',
        message: '¿Cerrar Project WMB e instalar ' + release.update.tag_name + '?',
        detail: 'Se detendrá la proyección y se cerrará el plugin. ' +
          (file.verified ? 'SHA-256 verificado.' : 'La publicación no incluye un SHA-256 para comparar.') +
          ' Windows puede mostrar un aviso de editor desconocido.',
        buttons: ['Cancelar', 'Cerrar e instalar'], defaultId: 0, cancelId: 0, noLink: true
      });
      if (answer.response !== 1 || disposed) return ready();
      try {
        await verifyForInstall(file);
      } catch (error) {
        staged = undefined;
        try {
          await file.discard();
        } catch {
          publish({ phase: 'error', message: 'Se bloqueó la instalación. Windows no permitió eliminar la copia temporal.' });
          return;
        }
        publish({ phase: 'error', message: error instanceof UpdateError ? error.message :
          'No se pudo verificar el instalador. Vuelve a descargarlo.' });
        return;
      }
      if (disposed || !closing.canQuit()) return ready();
      if (importing()) return ready(busy);
      // Electron's native relauncher waits for this process to exit. Launch the
      // per-user NSIS setup directly, without a shell or inherited app flags.
      app.relaunch({ execPath: file.path, args: [] });
      staged = undefined; // The relauncher now owns this file.
      closing.shutdown();
      app.quit();
    } catch {
      ready('No se pudo iniciar la instalación. Puedes abrir la publicación en GitHub.');
    }
  }

  for (const [channel, run] of [['updates:download', download], ['updates:install', install]] as const) {
    contents.ipc.handle(channel, event => {
      if (event.senderFrame !== contents.mainFrame || disposed || work) return;
      work = run().finally(() => { work = undefined; });
      return work;
    });
  }
  contents.ipc.handle('updates:cancel', event => {
    if (event.senderFrame === contents.mainFrame) controller?.abort();
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (release && url === release.update.releaseUrl) void shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });

  return {
    get active() { return !!work || !!staged || state?.phase === 'installing'; },
    async dispose() {
      disposed = true;
      controller?.abort();
      await work;
      await staged?.discard();
    }
  };
}
