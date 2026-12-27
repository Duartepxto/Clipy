import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'clipy-alert-'));
process.env.CLIPY_HOME = home;
process.env.CLIPY_WORKSPACE = join(home, 'agents');
const { db, getItem } = await import('../src/store.ts');
const { newAgent } = await import('../src/seed.ts');
const { askUser, createThread, shutdown } = await import('../src/runtime.ts');
const { answerFromAlert, askText, startPush } = await import('../src/push.ts');

const ua = createECDH('prime256v1'); ua.generateKeys();
const auth = randomBytes(16);
const got: any[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (_u: string, o: { body: Buffer }) => { got.push(open(o.body)); return new Response(null, { status: 201 }); }) as never;
function open(body: Buffer) {
  const idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const ikm = Buffer.from(hkdfSync('sha256', ua.computeSecret(asPub), auth, Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPub]), 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, body.subarray(0, 16), Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, body.subarray(0, 16), Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(ct.subarray(-16));
  return JSON.parse(Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]).subarray(0, -1).toString());
}
const phone = () => ({ id: 'd_1', name: 'Phone', createdAt: 1, lastSeen: 1, tokenHash: 'x', push: { endpoint: 'https://push.example/x', keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } } });
startPush();
const a = newAgent({ name: 'Max', memory: false });
const ask = async (title: string, detail: string) => {
  got.length = 0;
  db.devices = [phone()];
  const t = createThread(a.id, 'Task');
  const answer = askUser(t.id, title, detail);
  await new Promise((ok) => setTimeout(ok, 30));
  return { answer, msg: got[0], thread: t.id, item: String(got[0].tag).slice(4) };
};
afterEach(() => { got.length = 0; });
after(() => { globalThis.fetch = realFetch; shutdown(); });

test('Allow no aviso responde ao pedido, uma única vez', async () => {
  const q = await ask('Run a command', 'npm test');
  assert.equal(q.msg.title, 'Max needs you');
  assert.equal(q.msg.body, 'Run a command\nnpm test');
  assert.equal(q.msg.allow, true);
  assert.equal(answerFromAlert(q.msg.reply, 'always'), null);
  assert.deepEqual(answerFromAlert(q.msg.reply, 'allow'), { done: true });
  assert.equal(await q.answer, true);
  assert.equal(answerFromAlert(q.msg.reply, 'deny'), null);
});

test('Deny recusa; um pedido já respondido no computador não muda', async () => {
  const q = await ask('Delete a file', 'old.txt');
  assert.deepEqual(answerFromAlert(q.msg.reply, 'deny'), { done: true });
  assert.equal(await q.answer, false);
  const again = await ask('Delete a file', 'old.txt');
  const { decideApproval } = await import('../src/runtime.ts');
  decideApproval(again.thread, again.item, 'deny');
  assert.deepEqual(answerFromAlert(again.msg.reply, 'allow'), { done: false });
  assert.equal((getItem(again.thread, again.item) as { status: string }).status, 'denied');
});

test('um pedido que não cabe no aviso não se pode aprovar às cegas', async () => {
  const q = await ask('Run a command', `echo ok; ${'x '.repeat(200)} rm -rf /`);
  assert.equal(q.msg.allow, false);
  assert.match(q.msg.body, /Open Clipy to read all of it/);
  assert.equal(askText({ title: 't', detail: 'a\nb\nc\nd\ne\nf' }).whole, false);
  // e o servidor também não aceita, mesmo que o pedido venha à mão
  assert.equal(answerFromAlert(q.msg.reply, 'allow'), null);
  assert.deepEqual(answerFromAlert(q.msg.reply, 'deny'), { done: true });
});

test('tirar o telemóvel, ou inventar uma chave, não responde a nada', async () => {
  const q = await ask('Run a command', 'npm test');
  assert.equal(answerFromAlert('x'.repeat(32), 'allow'), null);
  db.devices = [];
  assert.equal(answerFromAlert(q.msg.reply, 'allow'), null);
});
