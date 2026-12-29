import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdtemp, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { UpdateProgress } from '../shared/contracts.cjs';
import { expectedHash, UpdateError, type Installer, type ReleaseAsset } from './update-assets.cjs';

export type DownloadedInstaller = {
  path: string; size: number; sha256: string; verified: boolean; discard: () => Promise<void>;
};

const assetHosts = new Set([
  'release-assets.githubusercontent.com', 'objects.githubusercontent.com', 'github-releases.githubusercontent.com'
]);
const incorrectSize = 'La descarga está incompleta o no tiene el tamaño publicado.';
const incorrectHash = 'El SHA-256 del instalador no coincide. Se descartó la descarga.';

async function readAsset(
  asset: ReleaseAsset, request: typeof fetch, signal: AbortSignal,
  resetTimeout: () => void, write: (chunk: Uint8Array, received: number) => Promise<void>
) {
  let url = asset.url;
  for (let redirects = 0; redirects <= 3; redirects++) {
    signal.throwIfAborted();
    const response = await request(url, {
      signal, redirect: 'manual', headers: { 'User-Agent': 'Project-WMB', 'Accept-Encoding': 'identity' }
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      const next = new URL(response.headers.get('location') ?? '', url);
      if (next.protocol !== 'https:' || !assetHosts.has(next.host) || next.username || next.password) {
        throw new UpdateError('GitHub redirigió la descarga a un destino no permitido.');
      }
      url = next.href;
      continue;
    }
    if (response.status !== 200 || !response.body || /text\/html/i.test(response.headers.get('content-type') ?? '')) {
      await response.body?.cancel();
      throw new UpdateError('GitHub no entregó el archivo solicitado (HTTP ' + response.status + ').');
    }
    const length = response.headers.get('content-length');
    if (length !== null && Number(length) !== asset.size) {
      await response.body.cancel();
      throw new UpdateError(incorrectSize);
    }
    const reader = response.body.getReader();
    const cancel = () => { void reader.cancel().catch(() => {}); };
    signal.addEventListener('abort', cancel, { once: true });
    let received = 0;
    try {
      for (;;) {
        signal.throwIfAborted();
        const { value, done } = await reader.read();
        signal.throwIfAborted();
        if (done) break;
        resetTimeout();
        received += value.length;
        if (received > asset.size) throw new UpdateError(incorrectSize);
        await write(value, received);
      }
      if (received !== asset.size) throw new UpdateError(incorrectSize);
      return;
    } finally {
      signal.removeEventListener('abort', cancel);
      await reader.cancel().catch(() => {});
    }
  }
  throw new UpdateError('Demasiadas redirecciones al descargar desde GitHub.');
}

async function checkWindowsExecutable(path: string, size: number) {
  const handle = await open(path, 'r');
  try {
    const dos = Buffer.alloc(64);
    const signature = Buffer.alloc(4);
    await handle.read(dos, 0, dos.length, 0);
    const offset = dos.readUInt32LE(60);
    if (dos.readUInt16LE() === 0x5a4d && offset >= 64 && offset + 4 <= size) {
      await handle.read(signature, 0, 4, offset);
      if (signature.readUInt32LE() === 0x4550) return;
    }
    throw new UpdateError('El archivo descargado no es un ejecutable de Windows.');
  } finally {
    await handle.close();
  }
}

export async function downloadInstaller(
  installer: Installer, temp: string, cancel: AbortSignal,
  notify: (progress: UpdateProgress) => void, request: typeof fetch = fetch, timeoutMs = 30000
): Promise<DownloadedInstaller> {
  const { file, checksums } = installer;
  const timeout = new AbortController();
  const signal = AbortSignal.any([cancel, timeout.signal]);
  const timer = setTimeout(() => timeout.abort(), timeoutMs);
  const reset = () => timer.refresh();
  let discard: DownloadedInstaller['discard'] | undefined;
  try {
    notify({ phase: 'downloading', received: 0, total: file.size });
    const manifests: string[] = [];
    if (checksums.reduce((sum, asset) => sum + asset.size, 0) > 1024 * 1024) {
      throw new UpdateError('El archivo de sumas de verificación es demasiado grande.');
    }
    for (const asset of checksums) {
      const bytes: Uint8Array[] = [];
      await readAsset(asset, request, signal, reset, async chunk => { bytes.push(chunk); });
      manifests.push(Buffer.concat(bytes).toString('utf8'));
    }
    const expected = expectedHash(installer, manifests);
    signal.throwIfAborted();
    const directory = await mkdtemp(join(temp, 'project-wmb-update-'));
    // Only this private, newly created staging directory can ever be removed.
    discard = () => rm(directory, { recursive: true, force: true, maxRetries: 3 });
    const path = join(directory, file.name);
    const partial = path + '.part';
    const hash = createHash('sha256');
    const handle = await open(partial, 'wx', 0o600);
    try {
      let percent = 0;
      await readAsset(file, request, signal, reset, async (chunk, received) => {
        await handle.writeFile(chunk);
        hash.update(chunk);
        const next = Math.floor(received * 100 / file.size);
        if (next !== percent && !signal.aborted) {
          percent = next;
          notify({ phase: 'downloading', received, total: file.size });
        }
      });
    } finally {
      await handle.close();
    }
    clearTimeout(timer);
    signal.throwIfAborted();
    notify({ phase: 'verifying' });
    const sha256 = hash.digest('hex');
    if (expected && expected !== sha256) throw new UpdateError(incorrectHash);
    await checkWindowsExecutable(partial, file.size);
    await rename(partial, path);
    signal.throwIfAborted();
    return { path, size: file.size, sha256, verified: expected !== null, discard };
  } catch (error) {
    await discard?.();
    if (timeout.signal.aborted) throw new UpdateError('La descarga no responde. Comprueba tu conexión.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// The operator may have left the download ready for hours during a presentation.
// Re-read the file after confirmation, even if GitHub supplied no checksum.
export async function verifyForInstall(download: DownloadedInstaller) {
  const stat = await lstat(download.path);
  if (!stat.isFile()) throw new UpdateError('El instalador descargado ya no está disponible.');
  if (stat.size !== download.size) throw new UpdateError(incorrectHash);
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(download.path)) hash.update(chunk);
  if (hash.digest('hex') !== download.sha256) throw new UpdateError(incorrectHash);
}
