import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Agent, AgentRequest, Thread } from '../../shared/types.ts';

// isola os dados antes de carregar o servidor
const home = mkdtempSync(join(tmpdir(), 'clipy-home-'));
process.env.CLIPY_HOME = home;
const { db, putItem, readItems } = await import('../src/store.ts');
const { chainOf, createRequest, deliver, recoverAfterRestart, LIMITS } = await import('../src/requests.ts');

const agent = (id: string, name: string) => ({ id, name, role: 'x', engine: 'claude', model: 'default', cwd: join(home, name) } as Agent);
const [A, B, C, D, E] = [agent('a', 'Ana'), agent('b', 'Bia'), agent('c', 'Rui'), agent('d', 'Duda'), agent('e', 'Nina')];
db.agents.push(A, B, C, D, E);
const thread = (id: string, agentId: string, origin?: Thread['origin']) => { const t: Thread = { id, agentId, title: id, engineSessionId: null, createdAt: Date.now(), updatedAt: Date.now(), origin }; db.threads.push(t); return t; };
const request = (r: Partial<AgentRequest> & Pick<AgentRequest, 'id' | 'fromAgentId' | 'toAgentId' | 'fromThreadId' | 'toThreadId'>): AgentRequest => {
  const full: AgentRequest = { parentId: null, rootId: r.id, depth: 1, brief: 'do it', status: 'running', reported: false, createdAt: Date.now(), updatedAt: Date.now(), ...r };
  db.requests.push(full);
  return full;
};

// cadeia: Ana (t_a) → Bia (t_b) → Rui (t_c)
thread('t_a', 'a');
thread('t_b', 'b', { kind: 'agent', agentId: 'a', requestId: 'r1' });
thread('t_c', 'c', { kind: 'agent', agentId: 'b', requestId: 'r2' });
request({ id: 'r1', fromAgentId: 'a', fromThreadId: 't_a', toAgentId: 'b', toThreadId: 't_b' });
request({ id: 'r2', fromAgentId: 'b', fromThreadId: 't_b', toAgentId: 'c', toThreadId: 't_c', parentId: 'r1', rootId: 'r1', depth: 2 });

test('pedidos: a cadeia vem do pedido de origem até ao agente desta conversa', () => {
  assert.deepEqual(chainOf('t_c', 'c'), ['a', 'b', 'c']);
  assert.deepEqual(chainOf('t_a', 'a'), ['a']);
});

test('pedidos: nada volta para quem está à espera na cadeia', () => {
  assert.throws(() => createRequest(C, 't_c', A, 'help'), /waiting on you/);
  assert.throws(() => createRequest(C, 't_c', B, 'help'), /waiting on you/);
  assert.throws(() => createRequest(A, 't_a', A, 'help'), /yourself/);
});

test('pedidos: no máximo 4 níveis', () => {
  thread('t_d', 'd', { kind: 'agent', agentId: 'c', requestId: 'r3' });
  request({ id: 'r3', fromAgentId: 'c', fromThreadId: 't_c', toAgentId: 'd', toThreadId: 't_d', parentId: 'r2', rootId: 'r1', depth: LIMITS.depth });
  assert.throws(() => createRequest(D, 't_d', E, 'help'), /4 agents deep/);
});

test('pedidos: o mesmo pedido duas vezes, ou a quem já acabou, é recusado sem rework', () => {
  thread('t_x', 'a');
  request({ id: 'r4', fromAgentId: 'a', fromThreadId: 't_x', toAgentId: 'e', toThreadId: 't_e1', brief: 'Write the report' });
  assert.throws(() => createRequest(A, 't_x', E, 'write the  report'), /already asked/);
  assert.throws(() => createRequest(A, 't_x', E, 'write the  report', { rework: true }), /already asked/);
  const r5 = request({ id: 'r5', fromAgentId: 'a', fromThreadId: 't_x', toAgentId: 'd', toThreadId: 't_d1', brief: 'Check the build', status: 'done', reported: true });
  assert.throws(() => createRequest(A, 't_x', D, 'Check the build'), /already finished/);
  r5.updatedAt = Date.now() - 60 * 60_000; // há uma hora: já não conta como agradecimento
  assert.ok(db.requests.length >= 5);
});

test('reinício: aprovações penduradas expiram e conversas cortadas ficam avisadas', () => {
  // sem pedidos por entregar (entregar arranca o motor de verdade)
  db.requests = [];
  thread('t_u', 'a');
  putItem('t_u', { id: 'u1', ts: 1, kind: 'user', text: 'faz isto' });
  putItem('t_u', { id: 'p1', ts: 2, kind: 'approval', reqId: 'x', tool: 'Bash', title: 'Run', detail: '', status: 'pending' });
  recoverAfterRestart();
  const items = readItems('t_u');
  assert.equal(items.find((i) => i.id === 'p1')?.kind === 'approval' && (items.find((i) => i.id === 'p1') as { status: string }).status, 'expired');
  assert.ok(items.some((i) => i.kind === 'notice' && /continue/.test(i.text)));
  // uma conversa que acabou bem não é tocada
  thread('t_ok', 'a');
  putItem('t_ok', { id: 'u2', ts: 1, kind: 'user', text: 'olá' });
  putItem('t_ok', { id: 'k2', ts: 2, kind: 'turn', durationMs: 5 });
  recoverAfterRestart();
  assert.equal(readItems('t_ok').length, 2);
});

test('a linha "Done:" da resposta diz se o pedido ficou feito', async () => {
  const { parseOutcome } = await import('../src/requests.ts');
  assert.equal(parseOutcome('Built it.\nDone: yes\nFiles: a.ts\nMissing: nothing'), 'yes');
  assert.equal(parseOutcome('Half way.\n**Done:** partly\nMissing: tests'), 'partly');
  assert.equal(parseOutcome('done: No\nMissing: access'), 'no');
  assert.equal(parseOutcome('Just some text without the lines'), undefined);
});

test('respostas: enquanto quem pediu espera por outro colega, a resposta fica guardada (um turno para todas)', () => {
  thread('t_hold', 'a');
  request({ id: 'rh1', fromAgentId: 'a', fromThreadId: 't_hold', toAgentId: 'b', toThreadId: 't_hb' });
  const done = request({ id: 'rh2', fromAgentId: 'a', fromThreadId: 't_hold', toAgentId: 'c', toThreadId: 't_hc', status: 'done', result: 'ok' });
  deliver(done);
  assert.equal(done.reported, false, 'ainda não foi entregue');
  assert.equal(readItems('t_hold').length, 0, 'nada apareceu na conversa de quem pediu');
  db.requests.find((r) => r.id === 'rh1')!.status = 'failed'; // não entrega aqui: entregar arranca o motor
});
