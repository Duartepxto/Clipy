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
  assert.equal(readText(root, '.env')?.text, '(ficheiro de credenciais escondido)');
  assert.equal(listDir(root, '')?.find((e) => e.name === '.env')?.secret, true);
});

test('isSecretName reconhece credenciais com separadores do Windows e do Unix', () => {
  for (const p of ['.env', 'sub\\.env', 'sub/.env', '.env.local', 'id_rsa', 'chave.pem', 'api.key', 'credentials.json']) assert.equal(isSecretName(p), true, p);
  for (const p of ['nota.md', 'sub/env.txt', 'environment.ts', 'monkey.txt']) assert.equal(isSecretName(p), false, p);
});
