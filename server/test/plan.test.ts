import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

process.env.CLIPY_HOME = mkdtempSync(join(tmpdir(), 'clipy-home-'));
const { blockedUntil, classifyError, notePlanLimit, planLabel, planLimits } = await import('../src/plan.ts');

test('erros: limite, sobrecarga, rede e definitivos não se tratam da mesma maneira', () => {
  assert.equal(classifyError('Claude AI usage limit reached|1794990600'), 'limit');
  assert.equal(classifyError('API Error: 429 Too Many Requests'), 'limit');
  assert.equal(classifyError('API Error: 529 Overloaded'), 'overloaded');
  assert.equal(classifyError('fetch failed: ECONNRESET'), 'network');
  assert.equal(classifyError("There's an issue with the selected model (claude-x). It may not exist"), 'fatal');
  assert.equal(classifyError('Not logged in · Please run /login'), 'fatal');
  assert.equal(classifyError('something odd happened'), 'other');
});

test('plano: bloqueado até a janela reiniciar; uma janela que já reiniciou volta a contar como permitida', () => {
  const soon = Math.floor(Date.now() / 1000) + 3600;
  notePlanLimit('five_hour', 'allowed', soon);
  assert.equal(blockedUntil(), null);
  notePlanLimit('five_hour', 'rejected', soon);
  assert.equal(blockedUntil(), soon * 1000);
  notePlanLimit('seven_day', 'rejected', Math.floor(Date.now() / 1000) - 10);
  assert.equal(planLimits().find((l) => l.type === 'seven_day')?.status, 'allowed');
  assert.equal(blockedUntil(), soon * 1000);
  assert.equal(planLabel('five_hour'), '5-hour');
  assert.equal(planLabel('seven_day'), 'weekly');
});

test('erros da conta (subscrição desligada, 403) não se repetem sozinhos', () => {
  assert.equal(classifyError('Your organization has disabled Claude subscription access for Claude Code'), 'fatal');
  assert.equal(classifyError('API Error: 403 Forbidden'), 'fatal');
});
