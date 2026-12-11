import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'clipy-delete-'));
process.env.CLIPY_HOME = home;
process.env.CLIPY_WORKSPACE = join(home, 'agents');
const { db } = await import('../src/store.ts');
const { newAgent } = await import('../src/seed.ts');
const { deleteAgent } = await import('../src/actions.ts');
const { allLive, isRunning, send, shutdown } = await import('../src/runtime.ts');

after(shutdown);

test('apagar um agente com trabalho em fila pára-o antes de o remover', () => {
  db.settings.parallelThreads = 0;
  const agent = newAgent({ name: 'Delete while busy', memory: false });
  const thread = send(agent.id, 'Work that waits for a slot', {});
  send(agent.id, 'And more', { threadId: thread.id });
  assert.equal(isRunning(thread.id), true);
  deleteAgent(agent);
  assert.equal(isRunning(thread.id), false);
  assert.equal(db.agents.some((a) => a.id === agent.id), false);
  assert.equal(agent.id in allLive(), false);
});
