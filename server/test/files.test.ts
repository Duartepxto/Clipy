import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { isSecretName, listDir, readText, safeJoin } from '../src/files.ts';

const root = mkdtempSync(join(tmpdir(), 'clipy-files-'));
writeFileSync(join(root, 'nota.md'), '# olá');
writeFileSync(join(root, '.env'), 'SEGREDO=1');

test('safeJoin aceita caminhos dentro da pasta do agente', () => {
  assert.equal(safeJoin(root, 'nota.md'), join(root, 'nota.md'));
  assert.equal(safeJoin(root, ''), root);
});

test('safeJoin recusa saídas da pasta', () => {
  assert.equal(safeJoin(root, '../fora.txt'), null);
  assert.equal(safeJoin(root, '..'), null);
  assert.equal(safeJoin(root, join(tmpdir(), 'outro')), null);
});

test('ficheiros de credenciais não são lidos', () => {
  assert.equal(readText(root, '.env')?.text, '(credentials file hidden)');
  assert.equal(listDir(root, '')?.find((e) => e.name === '.env')?.secret, true);
});

test('isSecretName reconhece credenciais com separadores do Windows e do Unix', () => {
  for (const p of ['.env', 'sub\\.env', 'sub/.env', '.env.local', 'id_rsa', 'chave.pem', 'api.key', 'credentials.json']) assert.equal(isSecretName(p), true, p);
  for (const p of ['nota.md', 'sub/env.txt', 'environment.ts', 'monkey.txt']) assert.equal(isSecretName(p), false, p);
});

test('uma só política decide o que se pode mostrar ou servir', async () => {
  const { isShareablePath } = await import('../src/files.ts');
  for (const bad of ['.env', 'app/.env.local', 'id_ed25519', 'cert.p12', '.npmrc', 'secrets.json', 'C:\\Users\\me\\.ssh\\config', '/home/me/.aws/credentials', 'proj/.git/config', 'C:\\Users\\me\\.clipy\\keys.json'])
    assert.equal(isShareablePath(bad), false, bad);
  for (const ok of ['report.md', 'site/index.html', 'C:\\Users\\me\\Clipy\\Max\\dashboard.html', 'C:\\Users\\me\\.clipy\\browser-downloads\\x\\invoice.pdf', '.gitignore', 'config.ts'])
    assert.equal(isShareablePath(ok), true, ok);
});
