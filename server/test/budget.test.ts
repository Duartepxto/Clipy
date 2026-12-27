import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'clipy-budget-'));
process.env.CLIPY_HOME = home;
process.env.CLIPY_WORKSPACE = join(home, 'agents');
const { db, readItems } = await import('../src/store.ts');
const { newAgent } = await import('../src/seed.ts');
const { applyAgentPatch } = await import('../src/actions.ts');
const { addItem, createThread, send, shutdown } = await import('../src/runtime.ts');
const { nextDay, overBudget, spentToday } = await import('../src/budget.ts');

after(shutdown);

test('um agente sem orçamento nunca fica parado por gastos', () => {
  const a = newAgent({ name: 'Free', memory: false });
  assert.equal(overBudget(a), false);
});

test('chegado ao limite do dia, as mensagens esperam na fila com um aviso', () => {
  db.settings.parallelThreads = 4;
  const a = newAgent({ name: 'Capped', memory: false });
  const old = createThread(a.id, 'Earlier work');
  addItem(old.id, { kind: 'turn', durationMs: 1000, costUsd: 1.5 });
  applyAgentPatch(a, { dailyBudgetUsd: 1 }, 'Changed');
  assert.equal(spentToday(a.id), 1.5);
  assert.equal(overBudget(a), true);
  const t = send(a.id, 'One more thing', {});
  const items = readItems(t.id);
  assert.ok(items.some((i) => i.kind === 'user' && i.queued), 'a mensagem fica na fila');
  assert.ok(items.some((i) => i.kind === 'notice' && /budget/.test(i.text)), 'e explica porquê');
});

test('o limite aceita só valores positivos', () => {
  const a = newAgent({ name: 'Bad budget', memory: false });
  applyAgentPatch(a, { dailyBudgetUsd: -5 as number }, 'Changed');
  assert.equal(a.dailyBudgetUsd, undefined);
  applyAgentPatch(a, { dailyBudgetUsd: 2.345 }, 'Changed');
  assert.equal(a.dailyBudgetUsd, 2.35);
});

test('o dia seguinte começa à meia-noite local', () => {
  const at = new Date(2026, 11, 11, 15, 30).getTime();
  assert.equal(nextDay(at), new Date(2026, 11, 12, 0, 0).getTime());
});
