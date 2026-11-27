import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { test } from 'node:test';
import { isNewerRelease, parseRelease } from '../../shared/releases.ts';
import { createUpdater } from '../src/updates.ts';

const bytes = Buffer.from('test installer');
const digest = 'sha256:' + createHash('sha256').update(bytes).digest('hex');
const name = 'Clipy-Setup-0.7.11.exe';
const url = 'https://github.com/Duartepxto/clipy-site/releases/download/v0.7.11/' + name;
const asset = { name, size: bytes.length, digest, state: 'uploaded', browser_download_url: url };
const release = { tag_name: 'v0.7.11', draft: false, prerelease: false, assets: [asset] };

test('compares versions numerically and requires stable public releases', () => {
  assert.ok(isNewerRelease('0.7.10', '0.7.9'));
  assert.ok(!isNewerRelease('0.7.9', '0.7.10'));
  assert.ok(!isNewerRelease('0.7.11', '0.7.11'));
  assert.throws(() => parseRelease({ ...release, prerelease: true }));
  assert.equal(parseRelease({ ...release, assets: [{ ...asset, browser_download_url: 'https://other.example/' }] }).windows, null);
});

test('chooses the versioned asset first and supports older aliases', () => {
  const aliasName = 'Clipy-Setup.exe';
  const alias = { ...asset, name: aliasName, browser_download_url: url.replace(name, aliasName) };
  assert.equal(parseRelease({ ...release, assets: [alias, asset] }).windows?.name, name);
  assert.equal(parseRelease({ ...release, assets: [alias] }).windows?.name, aliasName);
});

test('stages a checked Windows update and refuses a changed file', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: string) => input.startsWith('https://api.github.com/') ? Response.json(release) : new Response(bytes));
  const updater = createUpdater('0.7.10', 'win32');
  await assert.rejects(updater.download);
  assert.equal((await updater.check()).available, true);
  await assert.rejects(updater.installer);
  await updater.download();
  assert.equal((await updater.check()).ready, true);
  const path = await updater.installer();
  t.after(async () => { await rm(path, { force: true }); await rmdir(dirname(path)).catch(() => {}); });
  assert.equal(basename(path), name);
  assert.deepEqual(await readFile(path), bytes);
  await writeFile(path, 'changed bytes!');
  await assert.rejects(updater.installer, /changed/);
  assert.equal((await updater.check()).ready, false);
});

test('rejects a transfer with the wrong checksum', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: string) => input.startsWith('https://api.github.com/') ? Response.json(release) : new Response(Buffer.alloc(bytes.length)));
  const updater = createUpdater('0.7.10', 'win32');
  await updater.check();
  await assert.rejects(updater.download, /checksum/);
  await assert.rejects(updater.installer);
});
