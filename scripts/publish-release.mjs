import { execFile as exec, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, linkSync, mkdtempSync, readFileSync } from 'node:fs';
import { rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

const root = resolve(import.meta.dirname, '..');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const project = 'Duartepxto/clipy-site';
const tag = 'v' + version;
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
const token = gh('auth', 'token');
const source = JSON.parse(gh('api', 'repos/Duartepxto/Clipy/releases/tags/' + tag));
const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8').split(/^## /m)
  .find((section) => section.trimStart().startsWith(version + '\n'))?.split('\n').slice(1).join('\n').trim();
const setup = 'Clipy-Setup-' + version + '.exe';
const expected = new Map([
  [setup, [setup, 'Clipy-Setup.exe']],
  ['Clipy-' + version + '-arm64.dmg', ['Clipy-mac-AppleSilicon.dmg']],
  ['Clipy-' + version + '-x64.dmg', ['Clipy-mac-Intel.dmg']],
  ['Clipy-Android.apk', ['Clipy-Android.apk']],
]);
const assets = Array.from(expected, ([name, uploads]) => {
  const asset = source.assets.find((entry) => entry.name === name);
  if (!asset || !/^sha256:[a-f0-9]{64}$/.test(asset.digest || '')) throw new Error('Missing verified release asset ' + name);
  return { asset, uploads };
});
let publicRelease;
try { publicRelease = JSON.parse(gh('api', 'repos/' + project + '/releases/tags/' + tag)); }
catch {
  // GitHub's lookup by tag may exclude drafts. Query the release directly to resume one.
  try {
    publicRelease = JSON.parse(gh('release', 'view', tag, '-R', project, '--json', 'isDraft,assets'));
  } catch {
    gh('release', 'create', tag, '-R', project, '--draft', '--title', 'Clipy ' + version,
      '--notes', changelog || 'Windows installer: ' + setup);
  }
}
if (publicRelease && !(publicRelease.draft ?? publicRelease.isDraft)) {
  for (const {asset, uploads} of assets) {
    if (uploads.some((name) => publicRelease.assets.find((entry) => entry.name === name)?.digest !== asset.digest)) {
      throw new Error('The published release does not match the verified build.');
    }
  }
  console.log(tag + ' is already published and verified.');
  process.exit(0);
}
const dir = mkdtempSync(join(tmpdir(), 'clipy-publish-'));
const paths = [];
try {
  const results = await Promise.allSettled(assets.map(async ({ asset, uploads }) => {
    const signal = AbortSignal.timeout(900_000);
    const response = await fetch(asset.url + '?fresh=' + Date.now(), {
      redirect: 'manual', signal, headers: { Authorization: 'Bearer ' + token, Accept: 'application/octet-stream' },
    });
    const location = response.headers.get('location');
    const body = location && response.status === 302 ? await fetch(location, { signal }) : response;
    if (!body.ok || !body.body) throw new Error('Asset download failed for ' + asset.name);
    const hash = createHash('sha256');
    const file = join(dir, uploads[0]);
    paths.push(file);
    await pipeline(Readable.fromWeb(body.body), new Transform({ transform(chunk, _encoding, done) {
      hash.update(chunk);
      done(null, chunk);
    } }), createWriteStream(file));
    if (asset.digest !== 'sha256:' + hash.digest('hex')) throw new Error('Incorrect checksum for ' + asset.name);
    const files = [file];
    for (const alias of uploads.slice(1)) {
      const path = join(dir, alias);
      linkSync(file, path);
      paths.push(path);
      files.push(path);
    }
    await promisify(exec)('gh', ['release', 'upload', tag, '-R', project, ...files, '--clobber']);
    console.log(uploads.join(', ') + ' verified and uploaded');
  }));
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
  gh('release', 'edit', tag, '-R', project, '--draft=false', '--latest');
} finally {
  await Promise.allSettled(paths.map((path) => rm(path, { force: true })));
  await rmdir(dir).catch(() => {});
}
