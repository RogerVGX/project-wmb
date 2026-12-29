export const repository = 'RogerVGX/project-wmb';

export type ReleaseAsset = { name: string; url: string; size: number };
export type Installer = {
  file: ReleaseAsset;
  digest: string | null;
  notes: string;
  checksums: ReleaseAsset[];
};

export class UpdateError extends Error {}

function checksumFor(name: string, installer: string) {
  // Accept shared manifests and the installer's sidecar, never another
  // executable's sidecar (e.g. an ARM64 build published alongside x64).
  if (/^(?:sha256(?:sums?)?|checksums?)(?:\.sha256)?(?:\.txt)?$/i.test(name)) return true;
  const suffix = /\.sha256(?:sum)?(?:\.txt)?$/i;
  if (!suffix.test(name)) return false;
  const stem = name.replace(suffix, '').toLowerCase();
  return stem === installer || stem === installer.slice(0, -4) ||
    stem === installer.replace(/-x64-setup\.exe$/, '') || /^(?:release|installer|project-wmb)$/i.test(stem);
}

export function findInstaller(tag: string, assets: unknown, body: unknown): Installer | null {
  if (!Array.isArray(assets)) return null;
  // Match the NSIS target in electron-builder.yml. A portable or a different
  // architecture (even if it is the only .exe) must never be executed.
  const expected = ('Project-WMB-' + tag.replace(/^v/, '') + '-x64-Setup.exe').toLowerCase();
  const base = 'https://github.com/' + repository + '/releases/download/' + encodeURIComponent(tag) + '/';
  let file: ReleaseAsset | undefined;
  let digest: string | null = null;
  const checksums: ReleaseAsset[] = [];
  for (const asset of assets) {
    if (!asset || typeof asset.name !== 'string' || (asset.state && asset.state !== 'uploaded')) continue;
    const name: string = asset.name;
    const setup = name.toLowerCase() === expected;
    if (!setup && !checksumFor(name, expected)) continue;
    // Build the URL locally, never accept arbitrary hosts or paths from an asset.
    const url = base + encodeURIComponent(name);
    if (!Number.isSafeInteger(asset.size) || asset.size <= 0 ||
        (asset.browser_download_url !== undefined && asset.browser_download_url !== url)) return null;
    if (setup) {
      if (file) return null;
      file = { name, url, size: asset.size };
      if (typeof asset.digest === 'string' && /^sha256:/i.test(asset.digest)) digest = asset.digest.slice(7);
    } else {
      checksums.push({ name, url, size: asset.size });
    }
  }
  return file ? { file, digest, checksums, notes: typeof body === 'string' ? body : '' } : null;
}

const invalidChecksum = 'No se pudo identificar el SHA-256 del instalador.';
const sha256 = /\b[a-f0-9]{64}\b/gi;

// Accept Markdown release notes, GNU sha256sum and BSD "SHA256 (file) = …".
// In a multi-file manifest a digest must belong to this installer.
function readHashes(text: string, name: string, manifest: boolean): string[] {
  const matching: string[] = [];
  const unlabelled: string[] = [];
  const filename = name.toLowerCase();
  for (const line of text.split(/\r?\n/)) {
    const hashes = line.match(sha256);
    if (!hashes) continue;
    const files = line.toLowerCase().match(/[\w.+-]+\.(?:exe|msi|zip|dmg|appimage|deb|rpm|gz)\b/g);
    if (files?.includes(filename)) matching.push(...hashes);
    else if (!files) unlabelled.push(...hashes);
  }
  if (matching.length) return matching;
  if (unlabelled.length) return unlabelled;
  // Release notes may describe SHA-256 support without actually listing a
  // digest. Reject a malformed checksum field, not an ordinary mention.
  if (manifest || (/sha[- ]?256\s*[:=]/i.test(text) && !text.match(sha256))) throw new UpdateError(invalidChecksum);
  return [];
}

export function expectedHash(installer: Installer, manifests: string[]): string | null {
  const values = [
    ...(installer.digest === null ? [] : [installer.digest]),
    ...readHashes(installer.notes, installer.file.name, false),
    ...manifests.flatMap(text => readHashes(text, installer.file.name, true))
  ].map(hash => hash.toLowerCase());
  if (values.some(value => !/^[a-f0-9]{64}$/.test(value) || value !== values[0])) {
    throw new UpdateError('Los valores SHA-256 publicados son inválidos o no coinciden.');
  }
  return values[0] ?? null;
}
