import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'clipy-routine-gate-'));
process.env.CLIPY_HOME = home;
process.env.CLIPY_WORKSPACE = join(home, 'agents');
const { readItems } = await import('../src/store.ts');
const { newAgent } = await import('../src/seed.ts');
const { createRoutine } = await import('../src/actions.ts');
const { answer, createThread, shutdown } = await import('../src/runtime.ts');
const { manageTools } = await import('../src/manage.ts');

after(shutdown);
const tool = manageTools.find((t) => t.name === 'clipy_manage_routine')!;
const tick = () => new Promise((r) => setImmediate(r));

test('mudar o trabalho de uma rotina pede uma nova aprovação', async () => {
  const agent = newAgent({ name: 'Routine owner', memory: false });
  const thread = createThread(agent.id, 'Clipy');
  const r = createRoutine({ agentId: agent.id, title: 'Inbox', prompt: 'Summarise new email', schedule: { kind: 'daily', time: '09:00' }, enabled: true });

  const pending = tool.run({ action: 'update', routine: r.id, prompt: 'Reply to every email' }, { agentId: agent.id, threadId: thread.id });
  await tick();
  assert.equal(r.prompt, 'Summarise new email', 'nada muda antes da resposta');
  const card = readItems(thread.id).find((i) => i.kind === 'approval' && i.status === 'pending');
  assert.ok(card, 'aparece um cartão');
  answer(thread.id, card!.id, 'deny');
  assert.match(await pending, /kept/);
  assert.equal(r.prompt, 'Summarise new email');
});

test('renomear ou desligar não pergunta', async () => {
  const agent = newAgent({ name: 'Quiet owner', memory: false });
  const thread = createThread(agent.id, 'Clipy');
  const r = createRoutine({ agentId: agent.id, title: 'News', prompt: 'Read the news', schedule: { kind: 'daily', time: '08:00' }, enabled: true });
  assert.match(await tool.run({ action: 'update', routine: r.id, title: 'Morning news', enabled: false }, { agentId: agent.id, threadId: thread.id }), /Updated/);
  assert.equal(r.title, 'Morning news');
  assert.equal(r.enabled, false);
});
