import semver from 'semver';
import type { AvailableUpdate } from '../shared/contracts.cjs';

const repository = 'RogerVGX/project-wmb';
const endpoint = `https://api.github.com/repos/${repository}/releases/latest`;

export async function checkForUpdates(
  currentVersion: string,
  request: typeof fetch = fetch,
  timeoutMs = 5000
): Promise<AvailableUpdate | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await request(endpoint, {
      signal: controller.signal,
      redirect: 'error',
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Project-WMB' }
    });
    if (!response.ok) return null;
    const release: unknown = await response.json();
    if (!release || typeof release !== 'object' || !('tag_name' in release) ||
        ('draft' in release && release.draft) || ('prerelease' in release && release.prerelease)) return null;
    const tag = release.tag_name;
    if (typeof tag !== 'string' || tag.trim() !== tag) return null;
    // semver accepts an optional leading v and ignores build metadata in comparisons.
    const latest = semver.valid(tag);
    const current = semver.valid(currentVersion);
    if (!latest || !current || !semver.gt(latest, current)) return null;
    // Never pass a server-supplied URL to the operating system.
    return {
      tag_name: tag,
      releaseUrl: `https://github.com/${repository}/releases/tag/${encodeURIComponent(tag)}`
    };
  } catch {
    // A failed check must not interfere with an offline presentation.
    return null;
  } finally {
    clearTimeout(timer);
  }
}
