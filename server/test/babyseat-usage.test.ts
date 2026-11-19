import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Agent, ServerEvent } from '../../shared/types.ts';

// isola os dados antes de carregar o servidor
const home = mkdtempSync(join(tmpdir(), 'clipy-home-'));
process.env.CLIPY_HOME = home;
const { db, getItem, putItem, readActivity, readItems } = await import('../src/store.ts');
const { needsUser, requestPermission } = await import('../src/babyseat.ts');
const { addItem, answer, askUserDecision, createThread } = await import('../src/runtime.ts');
const { bus } = await import('../src/bus.ts');
const { usageReport } = await import('../src/usage.ts');
const { estimateCostUsd } = await import('../src/pricing.ts');

// O temporário do Windows fica no AppData, que a política trata como privado.
const fixtures = mkdtempSync(join(process.cwd(), 'clipy-permission-fixtures-'));
after(() => rmSync(fixtures, { recursive: true, force: true }));
const cwd = join(fixtures, 'Max');
mkdirSync(cwd);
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

test('baby-seat: a pasta atribuída passa; estar na pasta pessoal não concede acesso', () => {
  assert.equal(needsUser(max, { ...safe, action: 'Add zod as a dependency', command: 'npm install zod' }), null);
  assert.equal(needsUser(max, { ...safe, action: 'Install requests in the venv', command: 'pip install requests' }), null);
  assert.match(needsUser(max, { ...safe, paths: [join(homedir(), 'Documents', 'report.md')] })!, /couldn’t confirm/);
  assert.match(needsUser(max, { ...safe, paths: [join(homedir(), '.ssh', 'config')] })!, /private/);
  // um ficheiro do sistema, fora da pasta do utilizador (o CI corre em Linux)
  const system = process.platform === 'win32' ? 'C:\\Windows\\System32\\drivers\\etc\\hosts' : '/etc/hosts';
  assert.match(needsUser(max, { ...safe, paths: [system] })!, /couldn’t confirm/);
  assert.match(needsUser(max, { ...safe, command: 'npm install -g typescript' })!, /installs software/);
  assert.match(needsUser(max, { ...safe, action: 'Update the GPU driver' })!, /drivers/);
});

test('baby-seat: fora da pasta ou de alto risco vai sempre para ti', () => {
  assert.match(needsUser(max, { ...safe, paths: ['../Nova/secret.md'] })!, /unverified path/);
  assert.match(needsUser(max, { ...safe, action: 'git push origin main' })!, /publishes/);
  assert.match(needsUser(max, { ...safe, command: 'rm -rf build' })!, /deletes/);
  assert.match(needsUser(max, { ...safe, action: 'Install ffmpeg with winget' })!, /installs/);
  assert.match(needsUser(max, { ...safe, impact: 'reads the API key from .env' })!, /credentials/);
});

const repo = join(fixtures, 'Desktop', 'Clipy Project');
const site = join(repo, 'site');
const manifest = join(site, 'package.json');
const unassigned = join(fixtures, 'Desktop', 'Clipy Project-old');
mkdirSync(site, { recursive: true });
mkdirSync(unassigned);
writeFileSync(manifest, '{}');
writeFileSync(join(repo, '.env'), '');
symlinkSync(unassigned, join(repo, 'outside'), 'junction');

const read = {
  action: 'Ler o repositório local da Clipy para identificar e verificar o build do site público',
  why: 'Confirmar a pasta da versão atual, o comando de build, a pasta publicável e as dependências.',
  impact: 'Inspeção em modo de leitura de configurações e código do site. Sem modificar ficheiros, usar credenciais ou enviar dados.',
  reversible: true, local: true, inScope: false, paths: [repo],
};

function delegated(isCentral: boolean, userTask = 'Identifica como pôr a versão atual do site online.', brief = `Identifica a pasta real do site e os requisitos do build local. O repositório foi identificado em ${repo}, mas confirma se o site está aí.`) {
  const source = { ...max, id: isCentral ? 'central' : 'peer', name: isCentral ? 'Clipy' : 'Peer', central: isCentral };
  if (!db.agents.some((agent) => agent.id === source.id)) db.agents.push(source);
  if (!db.agents.includes(max)) db.agents.push(max);
  const root = createThread(source.id, userTask);
  addItem(root.id, { kind: 'user', text: userTask });
  addItem(root.id, { kind: 'user', text: 'I approved your proposal: the team is on the map now.' });
  const requestId = `rq_${root.id}`;
  const thread = createThread(max.id, brief, { kind: 'agent', agentId: source.id, requestId });
  db.requests.push({
    id: requestId, fromAgentId: source.id, fromThreadId: root.id, toAgentId: max.id, toThreadId: thread.id,
    parentId: null, rootId: requestId, depth: 1, brief, status: 'running', reported: false, createdAt: Date.now(), updatedAt: Date.now(),
  });
  return { agentId: max.id, threadId: thread.id };
}

test('Auto approves routine project tasks and escalates spending', () => {
  const auto = { ...max, approvals: 'auto' } as Agent;
  const local = { action: 'Instalar dependências', why: 'Build', impact: 'Project dependencies', command: 'pnpm install --frozen-lockfile', local: false };
  const readOnly = delegated(true, `Ler o repositório "${repo}".`);
  const build = delegated(true, `Corrigir e testar o projeto em "${repo}".`);
  assert.equal(needsUser(auto, local, build.threadId), null);
  const edit = { action: 'Aplicar alterações', why: 'Fix', impact: 'Project files', paths: [repo], local: true };
  assert.equal(needsUser(auto, edit, build.threadId), null);
  assert.ok(needsUser(auto, edit, readOnly.threadId));
  assert.ok(needsUser(auto, { ...local, action: 'Buy a subscription' }, build.threadId));
  assert.ok(needsUser(auto, { ...edit, action: 'Remove-Item -Recurse' }, build.threadId));
});

test('baby-seat: a local commit in an assigned repository requires the user’s commit instruction', () => {
  const request = { ...read, action: 'Commit the update', impact: 'Adds a local git commit', command: `git -C '${repo}' commit -m 'Update site'` };
  assert.equal(needsUser(max, request, delegated(true, `Faz commit no repositório "${repo}".`).threadId), null);
  assert.ok(needsUser(max, request, delegated(true, `Lê o repositório "${repo}".`).threadId));
  assert.ok(needsUser(max, request, delegated(true, `Não faças commit no repositório "${repo}".`).threadId));
});

test('baby-seat: leitura do repositório atribuído pela Clipy aprova o pedido original sem chat nem cartão', async () => {
  const ctx = delegated(true);
  assert.equal(needsUser(max, read, ctx.threadId), null);
  const events: ServerEvent[] = [];
  const unsubscribe = bus.on((event) => events.push(event));
  try {
    const decision = await requestPermission(ctx, read);
    assert.equal(decision.approved, true);
    assert.equal(decision.by, 'clipy');
    assert.deepEqual(readItems(ctx.threadId), []);
    assert.deepEqual(events.filter((event) => event.type === 'handoff').map(({ from, to }) => [from, to]), [[max.id, 'central'], ['central', max.id]]);
    assert.match(readActivity(1)[0].text, /Clipy allowed Max/);
  } finally {
    unsubscribe();
  }
});

test('baby-seat: âmbito delegado só cobre caminhos autorizados e leituras locais', () => {
  const ctx = delegated(true);
  const check = (changes: Partial<typeof read> & { command?: string }) => needsUser(max, { ...read, ...changes }, ctx.threadId);
  assert.equal(check({ paths: [manifest], command: `Get-Content -LiteralPath '${manifest}'` }), null);
  assert.ok(check({ paths: [manifest], command: `Get-Content -LiteralPath '${unassigned}'` }));
  assert.ok(check({ paths: [manifest], command: `Get-Content -LiteralPath '${manifest}'; Remove-Item x` }));
  assert.ok(check({ paths: [join(repo, '.env')] }));
  assert.ok(check({ paths: [join(repo, 'outside')] }));
  assert.ok(check({ paths: [join(repo, 'no-such-file')] }));
  assert.ok(check({ paths: [unassigned], inScope: true }));
  assert.ok(check({ paths: [manifest, unassigned], inScope: true }));
  assert.ok(check({ action: 'Alterar o package.json', paths: [manifest], inScope: true }));
  assert.ok(check({ local: false }));
  assert.ok(check({ reversible: false }));
  assert.ok(needsUser(max, { ...read, inScope: true }, delegated(false).threadId));
  assert.equal(needsUser(max, read, delegated(false, `Ler o repositório em "${repo}".`).threadId), null);
  assert.ok(needsUser(max, read, delegated(false, `Não ler o repositório em "${repo}".`).threadId));
  assert.ok(needsUser(max, read, delegated(true, `Não ler o repositório em "${repo}".`).threadId));
  assert.ok(needsUser(max, { ...read, inScope: true }, delegated(true, undefined, 'Identifica o build.').threadId));
});

test('baby-seat: uma subdelegação não alarga o âmbito da tarefa', () => {
  const parentContext = delegated(true, undefined, `Inspeciona o build em "${site}".`);
  const parent = db.requests.find((request) => request.toThreadId === parentContext.threadId)!;
  const child = { ...max, id: 'site-agent' };
  db.agents.push(child);
  const requestId = 'rq_site';
  const thread = createThread(child.id, 'Build', { kind: 'agent', agentId: max.id, requestId });
  db.requests.push({
    ...parent, id: requestId, fromAgentId: max.id, fromThreadId: parent.toThreadId,
    toAgentId: child.id, toThreadId: thread.id, parentId: parent.id, depth: 2,
    brief: `Ler o repositório em "${repo}".`,
  });
  assert.equal(needsUser(child, { ...read, paths: [manifest] }, thread.id), null);
  assert.ok(needsUser(child, { ...read, inScope: true }, thread.id));
});

test('baby-seat: os pedidos sensíveis aguardam o cartão e cada decisão só resolve o seu pedido', async () => {
  const ctx = delegated(true);
  const cases = [
    { action: 'Publicar o site' },
    { action: 'Alterar a conta externa' },
    { action: 'Alterar as credenciais' },
    { action: 'Comprar alojamento' },
    { action: 'Apagar a pasta do site' },
    { action: 'Mudar o formato dos ficheiros', reversible: false },
  ];
  for (const [index, changes] of cases.entries()) {
    let settled = false;
    const pending = requestPermission(ctx, { ...read, paths: [cwd], inScope: true, ...changes }).then((decision) => { settled = true; return decision; });
    await Promise.resolve();
    assert.equal(settled, false);
    const item = readItems(ctx.threadId).findLast((entry) => entry.kind === 'approval');
    assert.equal(item?.kind, 'approval');
    assert.equal(item.status, 'pending');
    answer(ctx.threadId, item.id, index === 0 ? 'always' : 'deny');
    assert.equal((await pending).approved, index === 0);
    const decided = getItem(ctx.threadId, item.id);
    assert.equal(decided?.kind, 'approval');
    assert.equal(decided.always, false);
  }
  const repeat = requestPermission(ctx, { ...read, paths: [cwd], inScope: true, ...cases[0] });
  const card = readItems(ctx.threadId).findLast((item) => item.kind === 'approval');
  assert.ok(card?.status === 'pending');
  answer(ctx.threadId, card.id, 'deny');
  assert.equal((await repeat).approved, false);
  assert.equal(max.alwaysAllow, undefined);
});

test('baby-seat: um cartão expirado deixa de aceitar uma decisão', async () => {
  const { threadId } = delegated(true);
  const pending = askUserDecision(threadId, 'title', 'detail', 'clipy_request_permission', 5);
  assert.equal(await pending, null);
  const card = readItems(threadId).findLast((item) => item.kind === 'approval');
  assert.ok(card?.status === 'expired');
  answer(threadId, card.id, 'allow');
  assert.deepEqual(getItem(threadId, card.id), card);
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
  if (!db.agents.includes(max)) db.agents.push(max);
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
