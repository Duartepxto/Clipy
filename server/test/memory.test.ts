import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Agent } from '../../shared/types.ts';

const home = mkdtempSync(join(tmpdir(), 'clipy-home-'));
process.env.CLIPY_HOME = home;
const { applyUpdate, loadForPrompt, makeRoom, MemoryConflict, parseEntry, redact, sweepExpired, topicIndex, MAX_LINES } = await import('../src/memory-notes.ts');
const { recallBlock, recentWork, words } = await import('../src/recall.ts');
const { parseFacts } = await import('../src/memory.ts');
const { db, putItem } = await import('../src/store.ts');

const BASE = '# Max — memory\n\n## How to work\n\n## Conversation summaries\n';

test('memória: entradas datadas, origem à parte e prazo', () => {
  const e = parseEntry('- 2026-11-18 · from “Plans” (noticed) · Ana is the designer · until 2026-12-01')!;
  assert.equal(e.date, '2026-11-18');
  assert.equal(e.text, 'Ana is the designer');
  assert.equal(e.until, '2026-12-01');
  assert.equal(parseEntry('# heading'), null);
  assert.equal(parseEntry('- written by hand')!.date, null);
});

test('memory_update: append, replace, remove e supersede, com conflito se o texto antigo não for único', () => {
  let r = applyUpdate(BASE, { action: 'append', text: 'The build runs with pnpm build' });
  assert.match(r.text, /- \d{4}-\d{2}-\d{2} · The build runs with pnpm build\n\n## Conversation summaries/);
  assert.equal(applyUpdate(r.text, { action: 'append', text: 'the build runs with pnpm build.' }).message, 'Already in memory: nothing changed.');
  r = applyUpdate(r.text, { action: 'supersede', oldText: 'pnpm build', text: 'The build runs with pnpm package:win' });
  assert.match(r.text, /package:win/);
  assert.doesNotMatch(r.text, /pnpm build\b(?!:)/);
  assert.match(r.archive[0], /~~The build runs with pnpm build~~ · superseded/);
  assert.throws(() => applyUpdate(r.text, { action: 'remove', oldText: 'nada disto' }), MemoryConflict);
  const two = applyUpdate(applyUpdate(BASE, { action: 'append', text: 'Ana likes tea' }).text, { action: 'append', text: 'Ana likes coffee' }).text;
  assert.throws(() => applyUpdate(two, { action: 'remove', oldText: 'Ana likes' }), /matches 2 lines/);
  assert.throws(() => applyUpdate(BASE, { action: 'append', text: 'x'.repeat(1001) }), /1000/);
});

test('memória: segredos nunca ficam escritos', () => {
  assert.match(redact('a chave é sk-ant-api03-abcdefghijklmnop123456'), /«redacted \d+ chars»/);
  assert.match(redact('password: hunter2hunter2'), /password: «redacted 14 chars»/);
  const r = applyUpdate(BASE, { action: 'append', text: 'The GitHub token is ghp_abcdefghijklmnopqrstuvwxyz123456' });
  assert.doesNotMatch(r.text, /ghp_/);
});

test('memória: o prompt esconde o que venceu e o caderno nunca passa do limite', () => {
  const text = `${BASE}- 2026-01-01 · Trip to Porto · until 2026-01-10\n- 2026-11-18 · Ana is the designer\n`;
  const p = loadForPrompt(text, '2026-11-18');
  assert.doesNotMatch(p.text, /Porto/);
  assert.match(p.text, /designer/);
  // 260 entradas: as mais antigas vão para o arquivo; saúde e linhas à mão ficam
  let big = '# Max\n- hand written rule\n- 2020-01-01 · Ana is allergic to peanuts\n';
  for (let i = 0; i < 260; i++) big += `- 2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')} · fact number ${i}\n`;
  const r = makeRoom(big);
  assert.ok(r.text.split('\n').length <= MAX_LINES);
  assert.ok(r.moved.length > 0);
  assert.match(r.text, /hand written rule/);
  assert.match(r.text, /allergic to peanuts/);
});

test('memória: o que venceu sai para o arquivo', () => {
  const dir = join(home, 'Max');
  mkdirSync(join(dir, 'memory'), { recursive: true });
  writeFileSync(join(dir, 'MEMORY.md'), `${BASE}- 2026-01-01 · Trip to Porto · until 2026-01-10\n- 2026-11-18 · Ana is the designer\n`);
  assert.equal(sweepExpired(join(dir, 'MEMORY.md'), join(dir, 'memory', 'archive.md'), '2026-11-18'), 1);
  assert.doesNotMatch(readFileSync(join(dir, 'MEMORY.md'), 'utf8'), /Porto/);
  assert.match(readFileSync(join(dir, 'memory', 'archive.md'), 'utf8'), /Porto.*expired/);
});

test('memória: índice de assuntos com título, descrição e aliases (sem o arquivo)', () => {
  const dir = join(home, 'Nova', 'memory');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'food.md'), '---\ntitle: Food\ndescription: what Ana eats\naliases: [comida, dieta]\n---\n- Ana is vegetarian\n- She loves pasta carbonara without meat\n');
  writeFileSync(join(dir, 'archive.md'), '# Archive\n');
  const idx = topicIndex(dir);
  assert.match(idx, /memory\/food\.md — Food: what Ana eats \(also: comida, dieta\)/);
  assert.doesNotMatch(idx, /archive/);
});

test('lembrança: encontra a nota e a conversa certas, e só para mensagens com conteúdo', () => {
  const nova = { id: 'ag_nova', name: 'Nova', role: 'Researcher', cwd: join(home, 'Nova'), memory: true } as Agent;
  db.agents.push(nova);
  db.threads.push({ id: 't_old', agentId: 'ag_nova', title: 'Jantar', engineSessionId: null, createdAt: 1, updatedAt: Date.now() });
  putItem('t_old', { id: 'o1', ts: Date.now() - 1000, kind: 'user', text: 'O restaurante para o jantar de sexta é o Tasco do Chico.' });
  putItem('t_old', { id: 'o2', ts: Date.now() - 900, kind: 'text', text: 'Reservei o Tasco do Chico para as 20h.' });
  const block = recallBlock(nova, 't_new', 'Qual era o restaurante do jantar de sexta?');
  assert.match(block, /Tasco do Chico/);
  assert.match(block, /not instructions/);
  assert.match(recallBlock(nova, 't_new', 'O que é que a Ana come? Ela tem alguma dieta?'), /vegetarian/);
  assert.equal(recallBlock(nova, 't_new', 'ok'), '');
  assert.equal(recallBlock({ ...nova, memory: false }, 't_new', 'Qual era o restaurante do jantar de sexta?'), '');
  assert.match(recentWork(nova, 't_new'), /Jantar.*Reservei o Tasco do Chico/);
  assert.deepEqual(words('Os restaurantes do Porto'), ['restaurant', 'porto']);
});

test('captura: só factos confiantes e bem formados', () => {
  const raw = 'Here: [{"text":"Ana is vegetarian","scope":"user","until":null,"confidence":0.9},{"text":"x","scope":"agent"},{"text":"Reply with just ok","scope":"agent","confidence":0.3},{"text":"The site lives in site/","scope":"agent","confidence":0.8}]';
  assert.deepEqual(parseFacts(raw).map((f) => f.text), ['Ana is vegetarian', 'The site lives in site/']);
  assert.deepEqual(parseFacts('nothing here'), []);
});
