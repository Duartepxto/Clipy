import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// isola os dados antes de carregar o servidor
const home = mkdtempSync(join(tmpdir(), 'clipy-home-'));
process.env.CLIPY_HOME = home;
const { db, putItem, readItems } = await import('../src/store.ts');
const { deleteThread } = await import('../src/runtime.ts');

test('apagar uma conversa parada tira-a da lista e apaga a transcrição', () => {
  db.threads.push({ id: 't_x', agentId: 'a', title: 'Teste', engineSessionId: null, createdAt: 1, updatedAt: 1 });
  putItem('t_x', { id: 'i1', ts: 1, kind: 'user', text: 'olá' });
  assert.equal(readItems('t_x').length, 1);
  assert.ok(existsSync(join(home, 'threads', 't_x.jsonl')));

  assert.equal(deleteThread('t_x'), true);
  assert.equal(db.threads.some((t) => t.id === 't_x'), false);
  assert.equal(readItems('t_x').length, 0);
  assert.equal(existsSync(join(home, 'threads', 't_x.jsonl')), false);
});

test('apagar uma conversa que não existe não parte nada', () => {
  assert.equal(deleteThread('t_nada'), true);
});
