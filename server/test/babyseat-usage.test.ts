import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Agent } from '../../shared/types.ts';

// isola os dados antes de carregar o servidor
const home = mkdtempSync(join(tmpdir(), 'clipy-home-'));
process.env.CLIPY_HOME = home;
const { db, putItem } = await import('../src/store.ts');
const { needsUser } = await import('../src/babyseat.ts');
const { usageReport } = await import('../src/usage.ts');
const { estimateCostUsd } = await import('../src/pricing.ts');

const cwd = join(home, 'Max');
const max = { id: 'ag_max', name: 'Max', cwd, model: 'claude-sonnet-5-5' } as Agent;
const safe = { action: 'Rename draft.md to notes.md', why: 'tidy', impact: 'one file renamed', reversible: true, local: true, inScope: true };

test('baby-seat: reversível, local e no âmbito passa sem te perguntar', () => {
  assert.equal(needsUser(max, safe), null);
  assert.equal(needsUser(max, { ...safe, paths: ['notes/draft.md', join(cwd, 'x.txt')] }), null);
});

test('baby-seat: escala o que não é reversível, local ou no âmbito', () => {
  assert.match(needsUser(max, { ...safe, reversible: false })!, /undone/);
  assert.match(needsUser(max, { ...safe, local: false })!, /outside this computer/);
  assert.match(needsUser(max, { ...safe, inScope: false })!, /job/);
  // sem dizer nada conta como "não"
  assert.ok(needsUser(max, { action: 'x', why: 'y', impact: 'z' }));
});

test('baby-seat: dependências do projeto e pastas do utilizador passam; sistema e pastas privadas não', () => {
  assert.equal(needsUser(max, { ...safe, action: 'Add zod as a dependency', command: 'npm install zod' }), null);
  assert.equal(needsUser(max, { ...safe, action: 'Install requests in the venv', command: 'pip install requests' }), null);
  assert.equal(needsUser(max, { ...safe, paths: [join(homedir(), 'Documents', 'report.md')] }), null);
  assert.match(needsUser(max, { ...safe, paths: [join(homedir(), '.ssh', 'config')] })!, /outside/);
  // um ficheiro do sistema, fora da pasta do utilizador (o CI corre em Linux)
  const system = process.platform === 'win32' ? 'C:\\Windows\\System32\\drivers\\etc\\hosts' : '/etc/hosts';
  assert.match(needsUser(max, { ...safe, paths: [system] })!, /outside/);
  assert.match(needsUser(max, { ...safe, command: 'npm install -g typescript' })!, /installs software/);
  assert.match(needsUser(max, { ...safe, action: 'Update the GPU driver' })!, /drivers/);
});

test('baby-seat: fora da pasta ou de alto risco vai sempre para ti', () => {
  assert.match(needsUser(max, { ...safe, paths: ['../Nova/secret.md'] })!, /outside Max’s folder/);
  assert.match(needsUser(max, { ...safe, action: 'git push origin main' })!, /publishes/);
  assert.match(needsUser(max, { ...safe, command: 'rm -rf build' })!, /deletes/);
  assert.match(needsUser(max, { ...safe, action: 'Install ffmpeg with winget' })!, /installs/);
  assert.match(needsUser(max, { ...safe, impact: 'reads the API key from .env' })!, /credentials/);
});

test('preços: opus/sonnet/haiku por 1M tokens, cache a 0,1× e 1,25×', () => {
  const m = 1_000_000;
  assert.equal(estimateCostUsd('claude-opus-4-8', { input: m, output: m, cacheRead: 0, cacheWrite: 0 }), 30);
  assert.equal(estimateCostUsd('sonnet', { input: m, output: 0, cacheRead: m, cacheWrite: m }), 3 + 0.3 + 3.75);
  assert.equal(estimateCostUsd('claude-haiku-5-5', { input: 0, output: m, cacheRead: 0, cacheWrite: 0 }), 5);
  assert.equal(estimateCostUsd('gpt-x', { input: m, output: m, cacheRead: 0, cacheWrite: 0 }), 0);
});

test('uso: semana começa às 00:00 UTC da 1.ª mensagem, dura 7 dias e a seguinte só começa na mensagem seguinte', () => {
  const DAY = 86_400_000;
  const d0 = Date.UTC(2026, 10, 2, 15, 30); // 2 nov, 15:30 UTC
  db.agents.push(max);
  db.threads.push({ id: 't_u', agentId: 'ag_max', title: 'uso', engineSessionId: null, createdAt: d0, updatedAt: d0 });
  const turn = (id: string, ts: number, input: number) => putItem('t_u', {
    id, ts, kind: 'turn', durationMs: 1, costUsd: 0, estimated: true,
    models: [{ model: 'claude-sonnet-5-5', input, output: 100, cacheRead: 50_000, cacheWrite: 1000, costUsd: estimateCostUsd('sonnet', { input, output: 100, cacheRead: 50_000, cacheWrite: 1000 }) }],
  });
  turn('i1', d0, 1000);
  turn('i2', d0 + 3 * DAY, 2000);
  // 10 dias depois: a 1.ª semana já acabou; esta começa uma nova à meia-noite UTC desse dia
  turn('i3', d0 + 10 * DAY, 4000);
  db.settings.weeklyTokenLimit = 100_000;

  const r = usageReport(d0 + 11 * DAY);
  assert.equal(r.week.start, Date.UTC(2026, 10, 12));
  assert.equal(r.week.resetsAt, Date.UTC(2026, 10, 19));
  // tokens da semana = input + output + escrita de cache (sem leituras de cache)
  assert.equal(r.week.tokens, 4000 + 100 + 1000);
  assert.equal(r.week.pct, 5100 / 100_000);
  assert.equal(r.weeks.length, 1);
  assert.equal(r.weeks[0].start, Date.UTC(2026, 10, 2));
  assert.equal(r.weeks[0].tokens, (1000 + 100 + 1000) + (2000 + 100 + 1000));
  // nos últimos 7 dias só entra o turno i3
  assert.equal(r.agents.ag_max.turns, 1);
  assert.equal(r.models.sonnet.cacheRead, 50_000);
  assert.ok(r.agents.ag_max.estimated);

  // depois do reset, sem mensagens novas, a semana ainda não começou
  const later = usageReport(d0 + 30 * DAY);
  assert.equal(later.week.start, null);
  assert.equal(later.week.tokens, 0);
});
