import assert from 'node:assert/strict';
import { test } from 'node:test';
import { smallModelOrder } from '../src/small-model.ts';

test('a memória usa primeiro a engine do agente', () => {
  const both = () => true;
  assert.deepEqual(smallModelOrder('codex', both), ['codex', 'claude']);
  assert.deepEqual(smallModelOrder('claude', both), ['claude', 'codex']);
  assert.deepEqual(smallModelOrder('opencode', both), ['claude', 'codex']);
});

test('só quem está instalado entra na lista', () => {
  assert.deepEqual(smallModelOrder('claude', (c) => c === 'codex'), ['codex']);
  assert.deepEqual(smallModelOrder('codex', () => false), []);
});
