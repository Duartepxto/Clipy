import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'clipy-light-'));
process.env.CLIPY_HOME = home;
process.env.CLIPY_WORKSPACE = join(home, 'agents');
const { db } = await import('../src/store.ts');
const { effectiveAgent } = await import('../src/runtime.ts');
const { createRoutine } = await import('../src/actions.ts');

test('uma rotina leve corre com o modelo rápido e pouco esforço; as outras conversas não mudam', () => {
  const agent = { ...db.agents[0], engine: 'claude' as const, model: 'opus', effort: 'high' as const };
  const light = createRoutine({ agentId: agent.id, title: 'Inbox', prompt: 'check', light: true });
  const full = createRoutine({ agentId: agent.id, title: 'Brief', prompt: 'brief' });
  const t = (routineId: string) => ({ origin: { kind: 'routine', routineId } }) as never;
  assert.deepEqual([effectiveAgent(t(light.id), agent).model, effectiveAgent(t(light.id), agent).effort], ['haiku', 'low']);
  assert.equal(effectiveAgent(t(full.id), agent).model, 'opus');
  assert.equal(effectiveAgent({ origin: { kind: 'user' } } as never, agent).model, 'opus');
  assert.equal(effectiveAgent(t(light.id), { ...agent, engine: 'codex', model: 'gpt' }).model, 'gpt');
});
