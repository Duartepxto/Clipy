import test from 'node:test';
import assert from 'node:assert/strict';
import { codexDelta } from '../src/engines/codex.ts';
import { selectedEffort, standardCredits } from '../../shared/codex.ts';

test('Codex resumes without charging past usage and repeated updates add zero', () => {
  const total = { inputTokens: 1900, cachedInputTokens: 900, outputTokens: 100 };
  const last = { inputTokens: 300, cachedInputTokens: 200, outputTokens: 20 };
  assert.deepEqual(codexDelta(total, last), { input: 100, cacheRead: 200, output: 20 });
  assert.deepEqual(codexDelta(total, last, total), { input: 0, cacheRead: 0, output: 0 });
  assert.deepEqual(codexDelta({ ...total, inputTokens: 1950 }, last, total), { input: 50, cacheRead: 0, output: 0 });
  assert.equal(codexDelta(total, { ...last, cachedInputTokens: 999 }), null);
});

test('Standard credit estimates price each token category once', () => {
  const tokens = { input: 1e6, cacheRead: 2e6, output: 3e6 };
  assert.equal(standardCredits({ model: 'gpt-6.2-sol', ...tokens }), 805);
  assert.equal(standardCredits({ model: 'gpt-6.2-astra', ...tokens }), 3220);
  assert.equal(standardCredits({ model: 'unknown', ...tokens }), null);
});

test('Codex uses supported effort and falls back to the model default', () => {
  const model = { id: 'a', name: 'A', efforts: ['low', 'xhigh'] as ('low' | 'xhigh')[], defaultEffort: 'low' as const };
  assert.equal(selectedEffort('max', model), 'xhigh');
  assert.equal(selectedEffort('ultra', model), 'low');
  assert.equal(selectedEffort('max', { ...model, efforts: ['max', 'xhigh'] }), 'max');
});
