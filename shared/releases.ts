export interface InstallerAsset {
  name: string;
  url: string;
  bytes: number;
  sha256: string;
}

export interface ClipyRelease {
  version: string;
  page: string;
  windows: InstallerAsset | null;
}

const PROJECT = 'Duartepxto/clipy-site';
const RELEASES = 'https://github.com/' + PROJECT + '/releases';
const VERSION = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;

export function isNewerRelease(available: string, installed: string): boolean {
  if (!VERSION.test(available) || !VERSION.test(installed)) return false;
  const next = available.split('.').map(Number);
  const current = installed.split('.').map(Number);
  const changed = next.findIndex((part, index) => part !== current[index]);
  return changed >= 0 && next[changed] > current[changed];
}

export function parseRelease(data: unknown): ClipyRelease {
  const release = data as { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown } | null;
  const tag = release?.tag_name;
  if (typeof tag !== 'string' || !tag.startsWith('v') || !VERSION.test(tag.slice(1)) ||
      release?.draft !== false || release?.prerelease !== false || !Array.isArray(release.assets)) {
    throw new Error('GitHub did not return a stable Clipy release.');
  }
  const version = tag.slice(1);
  let windows: InstallerAsset | null = null;
  // Older releases shipped a stable alias. New downloads use the versioned file.
  for (const name of ['Clipy-Setup-' + version + '.exe', 'Clipy-Setup.exe']) {
    const url = RELEASES + '/download/' + tag + '/' + name;
    const asset = release.assets.find((entry) => entry?.name === name && entry.state === 'uploaded' && entry.browser_download_url === url);
    if (asset && typeof asset.digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(asset.digest) &&
        Number.isSafeInteger(asset.size) && asset.size > 0 && asset.size <= 500_000_000) {
      windows = { name, url, bytes: asset.size, sha256: asset.digest.slice(7) };
      break;
    }
  }
  return { version, page: RELEASES + '/tag/' + tag, windows };
}

export async function latestClipyRelease(): Promise<ClipyRelease> {
  const response = await fetch('https://api.github.com/repos/' + PROJECT + '/releases/latest', {
    cache: 'no-cache', redirect: 'error', signal: AbortSignal.timeout(12_000),
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!response.ok) throw new Error('Could not reach the Clipy releases on GitHub. Try again in a moment.');
  return parseRelease(await response.json());
}
