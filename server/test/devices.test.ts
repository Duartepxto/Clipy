import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

process.env.CLIPY_HOME = mkdtempSync(join(tmpdir(), 'clipy-dev-'));
const d = await import('../src/devices.ts');

test('um código serve uma vez e dá uma chave que autentica', () => {
  const { code } = d.createPairingCode();
  const { token, device } = d.claimPairing(d.formatCode(code).toLowerCase(), 'Pixel de Teste', 'a');
  assert.equal(device.name, 'Pixel de Teste');
  assert.equal(d.authenticate(token)?.id, device.id);
  assert.throws(() => d.claimPairing(code, 'x', 'a'), /inválido/);
});

test('chaves falsas ou vazias não autenticam', () => {
  assert.equal(d.authenticate(null), null);
  assert.equal(d.authenticate('curta'), null);
  assert.equal(d.authenticate('x'.repeat(40)), null);
});

test('revogar um aparelho apaga a chave', () => {
  const { code } = d.createPairingCode();
  const { token, device } = d.claimPairing(code, 'Para apagar', 'b');
  assert.equal(d.removeDevice(device.id), true);
  assert.equal(d.authenticate(token), null);
  assert.equal(d.removeDevice(device.id), false);
});

test('travar tentativas seguidas com códigos errados', () => {
  for (let i = 0; i < 6; i++) assert.throws(() => d.claimPairing('ERRADO00', 'x', 'atacante'), /inválido/);
  assert.throws(() => d.claimPairing('ERRADO00', 'x', 'atacante'), /Demasiadas/);
  // outro aparelho não é afetado
  const { code } = d.createPairingCode();
  assert.ok(d.claimPairing(code, 'ok', 'outro').token);
});
