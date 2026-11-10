import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// isola os dados antes de carregar o servidor
process.env.CLIPY_HOME = mkdtempSync(join(tmpdir(), 'clipy-home-'));
const { nextRun } = await import('../src/routines.ts');

const base = { id: 'r', agentId: 'a', title: 't', prompt: 'p', enabled: true, lastRunAt: null, createdAt: 0 };

test('rotina diária corre à hora certa no próximo dia válido', () => {
  const from = new Date(2026, 10, 10, 10, 0).getTime(); // terça, 10:00
  const at = nextRun({ ...base, schedule: { kind: 'daily', time: '09:00', days: [1, 2, 3, 4, 5] } }, from)!;
  const d = new Date(at);
  assert.equal(d.getDate(), 11);
  assert.equal(d.getHours(), 9);
});

test('rotina de intervalo respeita o mínimo de 5 minutos', () => {
  const at = nextRun({ ...base, lastRunAt: 1000, schedule: { kind: 'interval', minutes: 1 } })!;
  assert.equal(at, 1000 + 5 * 60_000);
});

test('rotina desligada não tem próxima execução', () => {
  assert.equal(nextRun({ ...base, enabled: false, schedule: { kind: 'interval', minutes: 60 } }), null);
});
