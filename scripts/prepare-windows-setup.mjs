import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const version = '0.43.0';
const integrity = 'xhk8wnHk3aiBFSR0pd1Ye3ay2jKjgRardgBJLiB9nXJv0ZkbeP/wh3X7jMiKUfUGE1qqJrKdaM5szQ6iz8/8+w==';
const url = 'https://registry.npmjs.org/@agent-browser/cli-win32-x64-msvc/-/cli-win32-x64-msvc-' + version + '.tgz';
const work = mkdtempSync(join(tmpdir(), 'clipy-installer-'));
const output = resolve(import.meta.dirname, '../desktop/build/optional');

try {
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error('Could not download agent-browser (' + response.status + ')');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash('sha512').update(bytes).digest('base64') !== integrity) throw new Error('agent-browser package integrity check failed');
  const archive = join(work, 'agent-browser.tgz');
  writeFileSync(archive, bytes);
  const extract = (name) => execFileSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xOzf', archive, 'package/' + name], { maxBuffer: 32 * 1024 * 1024 });
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, 'agent-browser.exe'), extract('bin/agent-browser.exe'));
  writeFileSync(join(output, 'agent-browser-NOTICE.txt'), Buffer.concat([
    Buffer.from('agent-browser ' + version + '\nCopyright the agent-browser contributors\nhttps://github.com/vercel-labs/agent-browser\nLicensed under the Apache License, Version 2.0.\n\n'),
    extract('README.md'),
  ]));
  console.log('Verified agent-browser ' + version + ' for the Windows installer');
} finally {
  rmSync(work, { recursive: true, force: true });
}
