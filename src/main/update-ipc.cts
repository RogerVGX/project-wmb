import { app, shell, type BrowserWindow } from 'electron';
import type { AvailableUpdate } from '../shared/contracts.cjs';

export function registerUpdateCheck(control: BrowserWindow) {
  const contents = control.webContents;
  let check: Promise<AvailableUpdate | null> | undefined;
  let releaseUrl: string | undefined;

  // One request per control window, including reloads and simultaneous callers.
  contents.ipc.handle('updates:check', async event => {
    if (event.senderFrame !== contents.mainFrame) return null;
    check ??= import('./update-checker.js')
      .then(({ checkForUpdates }) => checkForUpdates(app.getVersion()))
      .catch(() => null);
    const update = await check;
    releaseUrl = update?.releaseUrl;
    return update;
  });

  contents.setWindowOpenHandler(({ url }) => {
    if (releaseUrl && url === releaseUrl) void shell.openExternal(releaseUrl).catch(() => {});
    return { action: 'deny' };
  });
}
