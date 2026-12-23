import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, mock, test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'clipy-check-'));
process.env.CLIPY_HOME = home;
process.env.CLIPY_WORKSPACE = join(home, 'agents');
const { newAgent } = await import('../src/seed.ts');
const { createRoutine, updateRoutine } = await import('../src/actions.ts');
const { cleanCheck, inferCheck, mailBoxes, mailMark, readPage, runCheck } = await import('../src/checks.ts');
const { runDue, startRoutines, stopRoutines } = await import('../src/routines.ts');
const { shutdown } = await import('../src/runtime.ts');

let page = { status: 200, body: '<title>Shop</title><p>Welcome</p>' };
const site = createServer((_q, res) => { res.writeHead(page.status, { 'Content-Type': 'text/html' }).end(page.body); });
await new Promise<void>((ok) => site.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${(site.address() as AddressInfo).port}/`;
after(() => { site.close(); shutdown(); });

/** Um servidor de email a fingir, com a conversa IMAP por escrito. */
function fakeMail(status: string, login = 'a1 OK done') {
  const sent: string[] = [];
  const sock = Object.assign(new EventEmitter(), {
    setEncoding() {}, destroy() {},
    write(s: string) {
      sent.push(s);
      const answer = s.startsWith('a1') ? `${login}\r\n` : s.startsWith('a2') ? `${status}\r\na2 OK done\r\n` : '';
      if (answer) setImmediate(() => { sock.emit('data', answer.slice(0, 5)); sock.emit('data', answer.slice(5)); });
      return true;
    },
  });
  setImmediate(() => sock.emit('data', '* OK ready\r\n'));
  return { sent, open: () => sock as never };
}
const box = { host: 'mail.example', port: 993, user: 'ana@example.com', pass: 'a"b\\c' };

test('email: lê o número da próxima mensagem sem abrir a caixa', async () => {
  const m = fakeMail('* STATUS INBOX (UIDNEXT 42 UIDVALIDITY 7)');
  assert.equal(await mailMark(box, m.open), '7:42');
  assert.equal(m.sent[0], 'a1 LOGIN "ana@example.com" "a\\"b\\\\c"\r\n');
  assert.ok(!m.sent.join('').match(/SELECT|FETCH|STORE/));
});

test('email: uma palavra-passe recusada ou com quebras de linha é um erro, nunca "sem novidades"', async () => {
  await assert.rejects(mailMark(box, fakeMail('', 'a1 NO bad password').open), /refused the sign-in/);
  await assert.rejects(mailMark({ ...box, pass: 'x\r\na9 DELETE INBOX' }, fakeMail('').open), /full check/);
});

test('email: usa as contas da app Email do agente; sem conta, o agente corre', async () => {
  const a = newAgent({ name: 'Mila', memory: false });
  const r = createRoutine({ agentId: a.id, title: 'Inbox', prompt: 'x', quiet: true, check: { kind: 'mail' } });
  assert.deepEqual(await runCheck(r, a), { news: true });
  a.mcpServers = [{ name: 'email', type: 'stdio', command: 'npx', args: [], env: { IMAP_HOST: 'h', IMAP_PORT: '993', EMAIL_USER: 'u', EMAIL_PASS: 'p' } }];
  assert.deepEqual(mailBoxes(a, []), [{ host: 'h', port: 993, user: 'u', pass: 'p' }]);
});

test('site: a primeira vez conta, depois só quando muda, cai ou mostra um erro', async () => {
  const a = newAgent({ name: 'Iris', memory: false });
  const r = createRoutine({ agentId: a.id, title: 'Site', prompt: 'x', quiet: true, check: { kind: 'site', url }, schedule: { kind: 'interval', minutes: 30 } });
  const first = await runCheck(r, a);
  assert.equal(first.news, true);
  r.seen = first.seen;
  assert.equal((await runCheck(r, a)).news, false);

  // sem novidades: não abre conversa, fica registado e poupa uma ida ao modelo
  assert.equal(await runDue(r), false);
  assert.equal(r.saved, 1);
  assert.equal(r.checkedAt, r.lastRunAt);

  page = { status: 500, body: 'oops' };
  assert.deepEqual(await runCheck(r, a), { news: true, seen: undefined });
  page = { status: 200, body: '<title>Shop</title><h1>Application error</h1>' };
  assert.equal((await runCheck(r, a)).news, true);
  page = { status: 200, body: '<title>Parked domain</title><p>Buy it</p>' };
  assert.equal((await runCheck(r, a)).news, true);
  r.check = { kind: 'site', url: 'http://127.0.0.1:1/' };
  assert.equal((await runCheck(r, a)).news, true);
});

test('o relógio verifica uma vez por intervalo, mesmo que a verificação demore', async () => {
  page = { status: 200, body: '<title>Shop</title><p>Welcome</p>' };
  const a = newAgent({ name: 'Bia', memory: false });
  const r = createRoutine({ agentId: a.id, title: 'Clock', prompt: 'x', quiet: true, check: { kind: 'site', url }, schedule: { kind: 'interval', minutes: 30 } });
  r.lastRunAt = Date.now() - 31 * 60_000;
  r.seen = '200 Shop';
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    startRoutines();
    for (let i = 0; i < 4; i++) { await new Promise((ok) => setTimeout(ok, 60)); mock.timers.tick(20_000); }
    await new Promise((ok) => setTimeout(ok, 60));
  } finally { stopRoutines(); mock.timers.reset(); }
  assert.equal(r.saved, 1);
});

test('mudar o trabalho esquece o que já foi visto; endereços estranhos não entram', () => {
  const a = newAgent({ name: 'Nova', memory: false });
  const r = createRoutine({ agentId: a.id, title: 'Site', prompt: 'x', quiet: true, check: { kind: 'site', url: 'example.com' } });
  assert.deepEqual(r.check, { kind: 'site', url: 'https://example.com/' });
  r.seen = '200 A';
  updateRoutine(r, { title: 'Other' });
  assert.equal(r.seen, '200 A');
  updateRoutine(r, { prompt: 'y' });
  assert.equal(r.seen, undefined);
  for (const bad of ['file:///etc/passwd', 'https://a:b@example.com', '']) assert.equal(cleanCheck({ kind: 'site', url: bad }), undefined);
});

test('as rotinas criadas antes, a partir das ideias, ganham a verificação', () => {
  assert.deepEqual(inferCheck('Check my email for anything urgent or that needs a reply from me today. List only those'), { kind: 'mail' });
  assert.deepEqual(inferCheck('Check that https://a.pt loads and works (status, obvious errors, main page content). Report'), { kind: 'site', url: 'https://a.pt/' });
  assert.equal(inferCheck('Check my email and archive newsletters'), undefined);
  assert.equal(readPage(true, 200, 'text/html', '').up, false);
});
