import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'clipy-queue-'));
process.env.CLIPY_HOME = home;
process.env.CLIPY_WORKSPACE = join(home, 'agents');
const { db, putItem, readItems } = await import('../src/store.ts');
const { newAgent } = await import('../src/seed.ts');
const { cancelQueued, isRunning, requeue, resumeQueue, send, sendQueuedNow, shutdown, stop } = await import('../src/runtime.ts');

after(shutdown);

test('stop before the engine receives the turn preserves the queued messages', async () => {
  db.settings.parallelThreads = 1;
  const agent = newAgent({ name: 'Queue test', memory: false });
  const thread = send(agent.id, 'First', {});
  send(agent.id, 'Second', { threadId: thread.id });
  stop(thread.id);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(isRunning(thread.id), false);
  assert.equal(thread.queuePaused, true);
  const items = readItems(thread.id);
  assert.ok(items.some((item) => item.kind === 'turn' && item.stop === 'interrupted'));
  assert.ok(items.some((item) => item.kind === 'user' && item.text === 'Second' && item.queued));
});

test('a restarted paused queue waits explicitly, even when it was waiting for capacity', () => {
  db.settings.parallelThreads = 0;
  const agent = newAgent({ name: 'Held test', memory: false });
  const thread = send(agent.id, 'Held', {});
  const waiting = readItems(thread.id).find((item) => item.kind === 'user' && item.queued);
  assert.ok(waiting && waiting.kind === 'user');
  assert.ok(isRunning(thread.id));
  stop(thread.id);
  assert.equal(thread.queuePaused, true);
  assert.equal(isRunning(thread.id), false);
  shutdown();
  requeue(thread.id, [{ itemId: waiting.id, text: waiting.text }]);
  assert.equal(isRunning(thread.id), false);
  assert.ok(resumeQueue(thread.id));
  assert.equal(thread.queuePaused, undefined);
  assert.ok(isRunning(thread.id));
  assert.ok(cancelQueued(thread.id, waiting.id));
  assert.equal(isRunning(thread.id), false);
});

test('send next delivers an existing queue entry after the previous turn ended', () => {
  db.settings.parallelThreads = 0;
  const agent = newAgent({ name: 'Priority test', memory: false });
  const thread = send(agent.id, 'First', {});
  send(agent.id, 'Priority', { threadId: thread.id });
  const items = readItems(thread.id);
  const priority = items.find((item) => item.kind === 'user' && item.text === 'Priority')!;
  assert.ok(sendQueuedNow(thread.id, priority.id));
  putItem(thread.id, { kind: 'notice', id: 'earlier', ts: 100, tone: 'info', text: 'Earlier output' });
  db.settings.parallelThreads = 1;
  assert.ok(resumeQueue(thread.id));
  const ordered = readItems(thread.id);
  assert.equal(ordered.at(-1)?.id, priority.id);
  assert.ok(ordered.some((item) => item.kind === 'user' && item.text === 'First' && item.queued));
  stop(thread.id);
});
