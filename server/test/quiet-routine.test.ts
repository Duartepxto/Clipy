import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'clipy-quiet-'));
process.env.CLIPY_HOME = home;
process.env.CLIPY_WORKSPACE = join(home, 'agents');
const { db } = await import('../src/store.ts');
const { newAgent } = await import('../src/seed.ts');
const { createRoutine } = await import('../src/actions.ts');
const { addItem, createThread, shutdown } = await import('../src/runtime.ts');
const { saidNothing, settleQuiet } = await import('../src/routines.ts');

after(shutdown);

test('reconhece a resposta "nada a dizer"', () => {
  assert.equal(saidNothing('NOTHING TO REPORT'), true);
  assert.equal(saidNothing('  nothing to report. '), true);
  assert.equal(saidNothing('Nothing to report, but one email from Ana needs a reply.'), false);
});

test('uma rotina silenciosa sem novidades sai de Hoje; com novidades fica', () => {
  const a = newAgent({ name: 'Mila', memory: false });
  const r = createRoutine({ agentId: a.id, title: 'Inbox', prompt: 'Check my inbox', quiet: true });
  const quiet = createThread(a.id, 'Inbox');
  quiet.origin = { kind: 'routine', routineId: r.id };
  addItem(quiet.id, { kind: 'text', text: 'NOTHING TO REPORT' });
  settleQuiet(quiet.id);
  assert.equal(db.threads.find((t) => t.id === quiet.id)?.archived, true);

  const news = createThread(a.id, 'Inbox');
  news.origin = { kind: 'routine', routineId: r.id };
  addItem(news.id, { kind: 'text', text: 'Ana asked to move Friday’s meeting.' });
  settleQuiet(news.id);
  assert.notEqual(db.threads.find((t) => t.id === news.id)?.archived, true);
});
