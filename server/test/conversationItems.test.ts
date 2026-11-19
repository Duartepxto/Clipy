import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conversationItems } from '../../shared/conversationItems.ts';
import type { Item } from '../../shared/types.ts';

test('legacy replies attach by request id even out of order and keep user quotations', () => {
  const card = (id: string): Item => ({ kind: 'handoff', id, ts: 1, requestId: id, fromAgentId: 'central', toAgentId: 'lead', text: id });
  const text = '[Reply from Lead · rq_second]\nAnswer\nObserved by Clipy: no tools used.\nThat is Lead own account, not a check: verify what matters before you rely on it.\nStill working on your other requests: Lead.';
  const delivery = { kind: 'user' as const, id: 'delivery', ts: 3, from: 'Lead', text };
  const quote = { kind: 'user' as const, id: 'quote', ts: 4, text };
  const first = card('rq_first'), second = card('rq_second');
  const expected = { ...second, status: 'done', result: 'Answer', agentName: 'Lead' };
  assert.deepEqual(conversationItems([second, first, delivery, quote]), [expected, first, quote]);
  const compact = conversationItems([delivery, delivery]);
  assert.equal(compact.length, 1);
  const [fallback] = compact;
  assert.equal(fallback.kind === 'handoff' && fallback.result, 'Answer');
  assert.deepEqual(conversationItems([delivery, second]), [expected]);
});
