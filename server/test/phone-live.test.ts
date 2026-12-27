import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Item } from '../../shared/types.ts';

process.env.CLIPY_HOME = mkdtempSync(join(tmpdir(), 'clipy-live-'));
const { db } = await import('../src/store.ts');
const { newAgent } = await import('../src/seed.ts');
const { bus } = await import('../src/bus.ts');
const { alertNative, attachLive, closeLive, dropNative, startLive } = await import('../src/phone-live.ts');
const { plain } = await import('../src/push.ts');

startLive();
const server = createServer((req, res) => attachLive(req.headers['x-device'] as string, res, Number(new URL(req.url!, 'http://x').searchParams.get('since')) || 0));
let base = '';
before(async () => { await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { closeLive(); server.close(); });
const device = (id: string) => { db.devices.push({ id, name: id, token: 'x', createdAt: 1, lastSeenAt: 1 } as unknown as (typeof db.devices)[number]); return id; };
type Msg = { t: string; seq?: number; title?: string; tag?: string; working?: unknown[] };
/** Abre o fio e devolve uma função que espera pela próxima mensagem. */
async function line(id: string, since = 0) {
  const stop = new AbortController();
  const r = await fetch(`${base}/?since=${since}`, { headers: { 'X-Device': id }, signal: stop.signal });
  const got: Msg[] = [], reader = r.body?.getReader();
  void (async () => { let text = ''; const d = new TextDecoder(); for (;;) { const { done, value } = await reader!.read(); if (done) return; text += d.decode(value, { stream: true }); let i; while ((i = text.indexOf('\n\n')) >= 0) { const m = text.slice(0, i); text = text.slice(i + 2); if (m.startsWith('data: ')) got.push(JSON.parse(m.slice(6))); } } })().catch(() => undefined);
  return { status: r.status, close: () => stop.abort(), next: async (t: string) => { for (let i = 0; i < 100; i++) { const at = got.findIndex((m) => m.t === t); if (at >= 0) return got.splice(at, 1)[0]; await new Promise((ok) => setTimeout(ok, 20)); } throw new Error(`no ${t}`); }, left: () => got.length };
}

test('an unknown phone gets nothing', async () => { assert.equal((await line('nobody')).status, 401); });

test('the first message says who is working, then alerts arrive once each', async () => {
  const id = device('p1');
  const l = await line(id);
  const first = await l.next('state');
  assert.deepEqual(first.working, []);
  assert.equal(alertNative({ title: 'Max finished', body: 'ok', tag: 'done-1' }), 1);
  assert.equal((await l.next('alert')).title, 'Max finished');
  assert.equal(l.left(), 0);
  l.close();
});

test('alerts sent while the phone was away arrive later, but not the ones it saw or that were answered', async () => {
  const id = device('p2');
  const l = await line(id); const { seq } = await l.next('state');
  alertNative({ title: 'seen', body: '', tag: 'a' });
  const seen = (await l.next('alert')).seq!;
  assert.ok(seen > seq!);
  l.close(); await new Promise((ok) => setTimeout(ok, 60));
  const agent = newAgent({ name: 'Q', memory: false });
  assert.ok(agent);
  alertNative({ title: 'answered elsewhere', body: '', tag: 'ask-i9' });
  alertNative({ title: 'missed', body: '', tag: 'b' });
  bus.emit({ type: 'item', threadId: 't', item: { id: 'i9', ts: 1, kind: 'approval', reqId: 'r', tool: 'Bash', title: 'x', detail: '', status: 'allowed' } as Item });
  const again = await line(id, seen);
  assert.equal((await again.next('alert')).title, 'missed');
  assert.equal(again.left(), 1); // só o estado
  again.close();
});

test('turning alerts off ends the connection and stops keeping alerts', async () => {
  const id = device('p3');
  const l = await line(id); await l.next('state');
  dropNative(id);
  assert.equal(db.devices.find((d) => d.id === id)?.native, undefined);
  alertNative({ title: 'late', body: '' });
  await new Promise((ok) => setTimeout(ok, 60));
  assert.equal(l.left(), 0);
});

test('a finished alert reads as plain text', () => {
  assert.equal(plain('**Done.** See [the page](http://x/y).\n\n- more'), 'Done. See the page.');
  assert.equal(plain('```js\ncode\n```\n\n## Shop is *live*'), 'Shop is live');
  assert.ok(plain('word '.repeat(90)).length <= 178);
});
