import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { getUpdateRelease } from '../dist-electron/main/update-checker.js';
import { expectedHash, findInstaller } from '../dist-electron/main/update-assets.cjs';
import { downloadInstaller, verifyForInstall } from '../dist-electron/main/update-download.cjs';

// Inert fixture with DOS/PE signatures, never executable code.
const bytes = Buffer.alloc(512);
bytes.write('MZ');
bytes.writeUInt32LE(128, 60);
bytes.write('PE', 128);
const sha = createHash('sha256').update(bytes).digest('hex');
const wrong = 'a'.repeat(64);
const tag = 'v0.2.7';
const name = 'Project-WMB-0.2.7-x64-Setup.exe';
const url = 'https://github.com/RogerVGX/project-wmb/releases/download/' + tag + '/' + name;
const asset = { name, size: bytes.length, browser_download_url: url, state: 'uploaded' };
const installer = findInstaller(tag, [asset], '');
const signal = new AbortController().signal;

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'wmb-test-download-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('selects only the newer Windows x64 NSIS asset and pins URLs to its repository and tag', async () => {
  const other = ['arm64-Setup.exe', 'x64-portable.exe', 'ia32-Setup.exe', 'x64-Setup.exe.zip'].map(
    suffix => ({ name: 'Project-WMB-0.2.7-' + suffix, size: 700 })
  );
  const response = async () => Response.json({ tag_name: tag, assets: [...other, asset] });
  assert.equal((await getUpdateRelease('0.2.6', response)).installer.file.url, url);
  assert.equal(await getUpdateRelease('0.2.7', response), null);
  for (const invalid of [
    ...other, { ...asset, size: 0 }, { ...asset, state: 'new' }, { ...asset, name: '../' + name },
    { ...asset, browser_download_url: 'https://example.org/' + name },
    { ...asset, browser_download_url: url.replace('v0.2.7', 'v0.2.0') }
  ]) assert.equal(findInstaller(tag, [invalid], ''), null);
  assert.equal(findInstaller(tag, [asset, asset], ''), null);
});

test('reads release notes, asset digest and matching lines in SHA-256 manifests', () => {
  for (const body of ['**SHA-256 del instalador**\n\n' + sha.toUpperCase(), 'Integridad (SHA-256): ' + sha, 'SHA256 del .exe: ' + sha, sha]) {
    assert.equal(expectedHash(findInstaller(tag, [asset], body), []), sha);
  }
  assert.equal(expectedHash(installer, []), null);
  assert.equal(expectedHash(findInstaller(tag, [asset], 'Ahora admite verificación SHA-256.'), []), null);
  assert.equal(expectedHash(findInstaller(tag, [{ ...asset, digest: 'sha256:' + sha }], ''), []), sha);
  for (const text of [sha, wrong + '  other.exe\n' + sha + ' *' + name, 'SHA256 (' + name + ') = ' + sha]) {
    assert.equal(expectedHash(installer, [text]), sha);
  }
  assert.throws(() => expectedHash(installer, ['invalid']), /SHA-256/);
  assert.throws(() => expectedHash(installer, [wrong + ' other.exe']), /SHA-256/);
  assert.throws(() => expectedHash(installer, [wrong + ' other-' + name]), /SHA-256/);
  assert.throws(() => expectedHash(findInstaller(tag, [asset], 'SHA-256: abcd'), []), /SHA-256/);
  assert.throws(() => expectedHash(findInstaller(tag, [asset], 'SHA-256: ' + sha), [wrong]), /SHA-256/);
});

test('streams through a GitHub redirect, reports bytes, and checks the installer again before handoff', async t => {
  const directory = await workspace(t);
  const progress = [];
  const target = 'https://release-assets.githubusercontent.com/objects/installer';
  const request = async (path, options) => {
    assert.equal(options.redirect, 'manual');
    if (path === url) return Response.redirect(target);
    assert.equal(path, target);
    return new Response(new ReadableStream({ start(stream) {
      stream.enqueue(bytes.subarray(0, 128));
      stream.enqueue(bytes.subarray(128));
      stream.close();
    }}));
  };
  const result = await downloadInstaller({ ...installer, notes: 'SHA256: ' + sha }, directory, signal,
    info => progress.push(info), request);
  assert.deepEqual(progress.map(p => p.received ?? p.phase), [0, 128, 512, 'verifying']);
  assert.equal(progress[1].total, 512);
  assert.equal(result.verified, true);
  assert.deepEqual(await readFile(result.path), bytes);
  await verifyForInstall(result);
  await writeFile(result.path, Buffer.alloc(bytes.length));
  await assert.rejects(verifyForInstall(result), /SHA-256/);
  await result.discard();
  assert.deepEqual(await readdir(directory), []);
});

test('supports .exe.sha256 and shared checksums, rejects corrupt or unavailable manifests', async t => {
  const directory = await workspace(t);
  for (const filename of [name + '.sha256', 'Project-WMB-0.2.7.sha256', 'checksums.txt', 'SHA256SUMS']) {
    const contents = sha + '  ' + name;
    const release = findInstaller(tag, [asset, { name: filename, size: contents.length }], '');
    const result = await downloadInstaller(release, directory, signal, () => {}, async path =>
      new Response(path === url ? bytes : contents));
    assert.equal(result.verified, true);
    await result.discard();
    await assert.rejects(downloadInstaller(release, directory, signal, () => {}, async path =>
      new Response(path === url ? bytes : contents.replace(sha, wrong))), /SHA-256/);
    await assert.rejects(downloadInstaller(release, directory, signal, () => {}, async () =>
      new Response(null, {status: 404})), /404/);
    assert.deepEqual(await readdir(directory), []);
  }
});

test('unsigned release without a checksum remains explicitly unverified and tamper detection still works', async t => {
  const directory = await workspace(t);
  const result = await downloadInstaller(installer, directory, signal, () => {}, async () => new Response(bytes));
  assert.equal(result.verified, false);
  await verifyForInstall(result);
  await writeFile(result.path, 'replaced');
  await assert.rejects(verifyForInstall(result), /SHA-256/);
  await result.discard();
});

test('failure, invalid payload and checksum mismatch leave no installer or partial file', async t => {
  const directory = await workspace(t);
  for (const [response, error, notes] of [
    [() => { throw Error('offline'); }, /offline/],
    [() => Response.redirect('https://example.org/file'), /destino/],
    [() => new Response(null, { status: 403 }), /403/],
    [() => new Response('<html>login</html>', { headers: { 'content-type': 'text/html' }}), /GitHub/],
    [() => new Response(Buffer.alloc(bytes.length)), /ejecutable/],
    [() => new Response(bytes.subarray(0, 100)), /tamaño/],
    [() => new Response(Buffer.alloc(bytes.length + 1)), /tamaño/],
    [() => new Response(bytes), /SHA-256/, 'SHA-256: ' + wrong]
  ]) {
    await assert.rejects(downloadInstaller({ ...installer, notes: notes ?? '' }, directory, signal, () => {}, response), error);
    assert.deepEqual(await readdir(directory), []);
  }
});

test('cancelling or timing out while the response stalls removes the partial download', {timeout:5000}, async t => {
  const directory = await workspace(t);
  for (const abort of [true, false]) {
    const controller = new AbortController();
    let stopped = false;
    const request = async () => new Response(new ReadableStream({
      start(stream) { stream.enqueue(bytes.subarray(0, 128)); },
      cancel() { stopped = true; }
    }));
    await assert.rejects(downloadInstaller(installer, directory, controller.signal,
      info => { if (abort && info.received > 0) controller.abort(); }, request, abort ? 2000 : 200),
      abort ? { name:'AbortError' } : /no responde/);
    assert.equal(stopped, true);
    assert.deepEqual(await readdir(directory), []);
  }
});
