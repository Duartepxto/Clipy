import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, test } from 'node:test';
import type { Agent, Item } from '../../shared/types.ts';

// um Claude de mentira à frente no PATH, e dados isolados, antes de carregar o servidor
const home = mkdtempSync(join(tmpdir(), 'clipy-home-'));
const bin = join(home, 'bin');
const fake = join(import.meta.dirname, 'fake-claude.mjs');
mkdirSync(bin);
writeFileSync(join(bin, 'claude.cmd'), `@"${process.execPath}" "${fake}" %*\r\n`);
writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fake}" "$@"\n`);
chmodSync(join(bin, 'claude'), 0o755);
process.env.PATH = bin + delimiter + process.env.PATH;
if (process.platform === 'win32') process.env.PATHEXT = '.CMD';
process.env.CLIPY_HOME = home;
process.env.CLAUDE_CONFIG_DIR = join(home, 'claude');
process.env.FAKE_LOG = join(home, 'args.log');
delete process.env.ANTHROPIC_API_KEY;
delete process.env.CLAUDE_CODE_OAUTH_TOKEN;

const { db, readItems } = await import('../src/store.ts');
const rt = await import('../src/runtime.ts');
const { createRequest } = await import('../src/requests.ts');
const { claudeSessionExpired, detectEngines } = await import('../src/engines/index.ts');
const { turnSpend } = await import('../src/engines/claude.ts');
const { atLeast } = await import('../src/engines/types.ts');

let count = 0;
const agent = (name: string, over: Partial<Agent> = {}): Agent => {
  const a = { id: `ag${++count}`, name, role: 'x', tagline: '', engine: 'claude', model: 'default', effort: 'medium', approvals: 'auto', memory: false, web: false, instructions: '', teamId: null, cwd: join(home, `${name}${count}`), createdAt: 1, ...over } as Agent;
  mkdirSync(a.cwd); db.agents.push(a); return a;
};
type K<T extends Item['kind']> = Extract<Item, { kind: T }>;
const of = <T extends Item['kind']>(tid: string, kind: T) => readItems(tid).filter((i): i is K<T> => i.kind === kind);
const until = async (ok: () => unknown, what: string) => { const end = Date.now() + 15_000; while (!ok()) { if (Date.now() > end) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 20)); } };
after(() => rt.shutdown());

test('custo: cada turno conta só o que gastou, não o total desde que o processo arrancou', async () => {
  const a = agent('Ana');
  let tid = '';
  for (let i = 1; i <= 3; i++) { tid = rt.send(a.id, 'hi', { threadId: tid || null }).id; await until(() => of(tid, 'turn').length === i && !rt.isRunning(tid), 'turn'); }
  assert.deepEqual(of(tid, 'turn').map((t) => t.models?.[0].input), [100, 100, 100]);
  for (const t of of(tid, 'turn')) assert.ok(Math.abs((t.costUsd || 0) - 0.01) < 1e-9);
  // o processo recomeçou a conta: o total mais baixo é o turno inteiro
  const m = (input: number) => ({ model: 'x', input, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0 });
  assert.equal(turnSpend({ usd: 1, models: [m(50)] }, { usd: 5, models: new Map([['x', m(400)]]) }).models[0].input, 50);
});

test('perguntas da engine: as respostas chegam mesmo ao agente', async () => {
  const t = rt.send(agent('Rui').id, 'ASKTEST');
  await until(() => of(t.id, 'question').length === 2, 'questions');
  const [colour, size] = of(t.id, 'question');
  assert.deepEqual([colour.details?.[0], size.multi], ['warm', true]);
  rt.answerQuestion(t.id, colour.id, 'Blue');
  rt.answerQuestion(t.id, size.id, 'S, L');
  await until(() => of(t.id, 'turn').length, 'turn');
  assert.match(of(t.id, 'text').at(-1)!.text, /"Red or Blue\?":"Blue","Size\?":"S, L"/);
});

test('trabalho em segundo plano: o pedido só fecha com o resultado a sério', async () => {
  const max = agent('Max'), nova = agent('Nova');
  const from = rt.createThread(max.id, 'x');
  const { request, thread } = createRequest(max, from.id, nova, 'BGTEST run the build');
  await until(() => of(thread.id, 'turn').length === 1, 'first turn');
  assert.equal(request.status, 'running');
  assert.equal(rt.getLive(nova.id).background?.[0].title, 'the build');
  await until(() => request.status === 'done', 'request');
  assert.match(request.result || '', /finished: 42/);
  assert.equal(rt.getLive(nova.id).background, undefined);
});

test('subagentes: o que eles escrevem não aparece como fala do agente', async () => {
  const t = rt.send(agent('Sub').id, 'SUBTEST');
  await until(() => of(t.id, 'turn').length, 'turn');
  assert.deepEqual(of(t.id, 'text').map((i) => i.text), ['main says done']);
});

test('mensagem a meio: entra no trabalho em curso, e uma pergunta à parte não o pára', async () => {
  const a = agent('Eva');
  const t = rt.send(a.id, 'STEERTEST');
  await until(() => of(t.id, 'tool').length, 'tool');
  rt.askAside(t.id, 'how is it going?');
  rt.send(a.id, 'use BANANA', { threadId: t.id });
  assert.equal(of(t.id, 'user').at(-1)?.steered, true);
  await until(() => of(t.id, 'turn').some((x) => !x.side), 'turn');
  assert.ok(of(t.id, 'text').some((i) => /heard: .*BANANA/.test(i.text)));
  await until(() => of(t.id, 'text').some((i) => i.side && i.text === 'SIDE ANSWER' && !i.streaming), 'side answer');
  assert.ok(readFileSync(process.env.FAKE_LOG!, 'utf8').split('\n').some((l) => l.includes('--fork-session') && l.includes('Read,Grep,Glob')));
});

test('travão: em Auto o normal passa, o que pesa pergunta e o que destrói nunca corre', async () => {
  const a = agent('Leo');
  const last = (tid: string) => of(tid, 'text').at(-1)?.text || '';
  const ok = rt.send(a.id, 'RUN npm test');
  await until(() => of(ok.id, 'turn').length, 'safe');
  assert.match(last(ok.id), /^allow/); assert.equal(of(ok.id, 'approval').length, 0);
  const bad = rt.send(a.id, 'RUN rm -rf ~/');
  await until(() => of(bad.id, 'turn').length, 'never');
  assert.match(last(bad.id), /^deny: Clipy blocks/);
  const push = rt.send(a.id, 'RUN git push --force origin feature');
  await until(() => of(push.id, 'approval').length, 'ask');
  const card = of(push.id, 'approval')[0];
  assert.match(card.risk || '', /history/);
  rt.answer(push.id, card.id, 'always');
  await until(() => of(push.id, 'turn').length, 'asked');
  assert.match(last(push.id), /^allow/); assert.equal(a.alwaysAllow, undefined);
});

test('às voltas: avisa o agente, depois pára o turno e conta como falha', async () => {
  const t = rt.send(agent('Zed').id, 'LOOPTEST');
  await until(() => of(t.id, 'turn').length, 'stopped');
  assert.equal(of(t.id, 'notice').length, 2);
  assert.match(of(t.id, 'notice')[1].text, /stopped it/);
});

test('login recusado e versão antiga aparecem como são', async () => {
  const t = rt.send(agent('Log').id, 'AUTHTEST');
  await until(() => of(t.id, 'notice').length, 'notice');
  assert.equal(of(t.id, 'notice')[0].engine, 'claude');
  process.env.FAKE_VERSION = '2.1.168';
  const claude = (await detectEngines(true)).find((e) => e.id === 'claude')!;
  assert.equal(claude.signedIn, false);
  assert.ok(claude.outdated?.command);
  mkdirSync(process.env.CLAUDE_CONFIG_DIR!, { recursive: true });
  const file = join(process.env.CLAUDE_CONFIG_DIR!, '.credentials.json');
  writeFileSync(file, JSON.stringify({ claudeAiOauth: { expiresAt: 1000 } }));
  assert.equal(claudeSessionExpired(), true);
  writeFileSync(file, JSON.stringify({ claudeAiOauth: { expiresAt: 1000, refreshToken: 'x' } }));
  assert.equal(claudeSessionExpired(), false);
  assert.ok(atLeast('2.2.0', '2.1.284') && !atLeast('2.1.9', '2.1.284'));
});
