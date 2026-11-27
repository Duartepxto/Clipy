import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isNewerRelease, latestClipyRelease, type ClipyRelease, type InstallerAsset } from '../../shared/releases.ts';

async function verifyInstaller(file: string, asset: InstallerAsset) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(file)) {
    bytes += chunk.length;
    if (bytes > asset.bytes) throw new Error('The update file changed. Download it again.');
    hash.update(chunk);
  }
  if (bytes !== asset.bytes || hash.digest('hex') !== asset.sha256) throw new Error('The update file changed. Download it again.');
}

export function createUpdater(installed: string, platform = process.platform) {
  let latest: ClipyRelease | null = null;
  let ready: { version: string; file: string; asset: InstallerAsset } | null = null;
  let downloading = false;

  async function check() {
    const release = await latestClipyRelease();
    latest = release;
    return {
      release,
      available: isNewerRelease(release.version, installed),
      canInstall: platform === 'win32' && !!release.windows,
      ready: ready?.version === release.version && ready?.asset.sha256 === release.windows?.sha256,
    };
  }

  async function download() {
    const release = latest;
    if (platform !== 'win32' || !release?.windows || !isNewerRelease(release.version, installed)) {
      throw new Error('Check for a Windows update first.');
    }
    if (downloading) throw new Error('An update is already downloading.');
    downloading = true;
    const asset = release.windows;
    let dir: string | undefined;
    let file: string | undefined;
    try {
      const response = await fetch(asset.url, { signal: AbortSignal.timeout(900_000) });
      if (!response.ok || !response.body) throw new Error('The installer could not be downloaded.');
      dir = await mkdtemp(join(tmpdir(), 'clipy-update-'));
      file = join(dir, 'Clipy-Setup-' + release.version + '.exe');
      const hash = createHash('sha256');
      let bytes = 0;
      const verifyStream = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          bytes += chunk.length;
          if (bytes > asset.bytes) { done(new Error('The download exceeded the published file size.')); return; }
          hash.update(chunk);
          done(null, chunk);
        },
      });
      await pipeline(Readable.from(response.body as unknown as AsyncIterable<Uint8Array>), verifyStream, createWriteStream(file, { flags: 'wx' }));
      if (bytes !== asset.bytes || hash.digest('hex') !== asset.sha256) throw new Error('The installer did not match the published checksum.');
      if (process.platform === 'win32') {
        // Mark the installer as an Internet download so Windows can apply its usual checks.
        await writeFile(file + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=' + asset.url + '\r\n').catch(() => {});
      }
      if (ready) {
        await rm(ready.file, { force: true }).catch(() => {});
        await rmdir(dirname(ready.file)).catch(() => {});
      }
      ready = { version: release.version, file, asset };
    } catch (error) {
      if (file) await rm(file, { force: true }).catch(() => {});
      if (dir) await rmdir(dir).catch(() => {});
      throw error;
    } finally {
      downloading = false;
    }
  }

  async function installer() {
    const staged = ready;
    if (platform !== 'win32' || !staged || downloading || !isNewerRelease(staged.version, installed) ||
        staged.version !== latest?.version || staged.asset.sha256 !== latest?.windows?.sha256) {
      throw new Error('Download the latest installer first.');
    }
    try {
      await verifyInstaller(staged.file, staged.asset);
    } catch (error) {
      ready = null;
      await rm(staged.file, { force: true }).catch(() => {});
      await rmdir(dirname(staged.file)).catch(() => {});
      throw error;
    }
    return staged.file;
  }

  return { check, download, installer };
}
