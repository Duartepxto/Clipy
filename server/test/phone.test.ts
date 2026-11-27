import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import QRCode from 'qrcode';
import { WebSocket } from 'ws';

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = (probe.address() as { port: number }).port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

function http(url: string, headers: Record<string, string>, body?: object): Promise<Response> {
  return new Promise((resolve, reject) => {
    const req = request(url, { headers, method: body ? 'POST' : 'GET', agent: false }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode, headers: res.headers as Record<string, string> })));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(body && JSON.stringify(body));
  });
}

test('emparelha num endereço privado e revoga a sessão HTTP e o WebSocket', { timeout: 10_000 }, async (t) => {
  const port = await freePort();
  process.env.CLIPY_HOME = mkdtempSync(join(tmpdir(), 'clipy-phone-'));
  process.env.CLIPY_PHONE_PORT = String(port);
  const { startServer } = await import('../src/index.ts');
  const server = await startServer({ port: 0 });
  t.after(server.close);
  const desktop = (path: string, method = 'GET', body?: object) => fetch(server.url + '/api/phone-access' + path, {
    method, body: body && JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'X-Clipy': '1' },
  });

  const { db } = await import('../src/store.ts');
  const { newAgent } = await import('../src/seed.ts');
  const { send } = await import('../src/runtime.ts');
  db.settings.parallelThreads = 0;
  const agent = newAgent({ name: 'Windows workspace test', cwd: process.env.CLIPY_HOME, memory: false });
  const thread = send(agent.id, 'Local message');

  const mobile = `http://127.0.0.1:${port}`;
  const privateOrigin = `http://10.55.12.7:${port}`;
  assert.equal((await desktop('', 'POST', { enabled: true })).status, 200);
  for (const invalid of ['http://example.com:8878', 'https://user@example.com', 'https://example.com/api', 'https://example.com/?key=value']) {
    process.env.CLIPY_PHONE_PRIVATE_ORIGIN = invalid;
    const access = await (await desktop('')).json();
    assert.ok(!access.urls.some((link: { kind: string }) => link.kind === 'private'));
  }
  process.env.CLIPY_PHONE_PRIVATE_ORIGIN = 'https://clipy.example.com/';
  const secureAccess = await (await desktop('')).json();
  assert.deepEqual(secureAccess.urls.find((link: { kind: string }) => link.kind === 'private'), { url: 'https://clipy.example.com', kind: 'private' });

  process.env.CLIPY_PHONE_PRIVATE_ORIGIN = privateOrigin;
  const pairing = await (await desktop('/pair', 'POST')).json();
  const link = pairing.links.find((link: { kind: string }) => link.kind === 'private');
  assert.equal(link.url, privateOrigin);
  const svg = { type: 'svg', margin: 1, color: { dark: '#0f0e0c', light: '#f2ede3' } } as const;
  assert.equal(link.app, await QRCode.toString(`clipy://pair?u=${encodeURIComponent(privateOrigin)}&c=${pairing.code}`, svg));
  assert.equal(link.svg, await QRCode.toString(`${privateOrigin}/#pair=${pairing.code}`, svg));

  const claim = () => fetch(mobile + '/p/claim', { method: 'POST', body: JSON.stringify({ code: pairing.display, name: 'Android de teste' }) });
  const first = await claim();
  assert.equal(first.status, 200);
  const { token, device } = await first.json();
  assert.equal((await claim()).status, 403);
  const headers = { Authorization: `Bearer ${token}` };
  assert.equal((await fetch(mobile + '/p/me')).status, 401);
  assert.equal((await fetch(mobile + '/p/me', { headers })).status, 200);
  assert.equal((await fetch(mobile + '/api/phone-access', { headers })).status, 404);
  assert.equal((await fetch(mobile + '/mcp', { method: 'POST', headers })).status, 404);

  const wsUrl = mobile.replace('http:', 'ws:') + '/ws';
  for (const badUrl of [wsUrl, wsUrl + '?token=invalid']) {
    const rejected = new WebSocket(badUrl);
    const [error] = await once(rejected, 'error');
    assert.match(String(error), /401/);
  }
  const ws = new WebSocket(wsUrl + '?token=' + token);
  t.after(() => ws.terminate());
  const [message] = await once(ws, 'message');
  const event = JSON.parse(message.toString());
  assert.equal(event.type, 'snapshot');
  assert.ok(!('settings' in event.data));
  assert.ok(event.data.threads.some((entry: { id: string }) => entry.id === thread.id));
  const remote = (path: string, body?: object) => fetch(mobile + path, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', 'X-Clipy': '1' },
    body: body && JSON.stringify(body),
  });
  assert.equal((await remote('/api/send', { agentId: agent.id, threadId: thread.id, text: 'Remote message' })).status, 200);
  assert.equal((await remote('/api/threads/' + thread.id + '/stop')).status, 200);
  assert.equal(thread.queuePaused, true);
  assert.equal((await remote('/api/threads/' + thread.id + '/queue/resume')).status, 200);
  assert.equal(thread.queuePaused, undefined);
  const history = await (await fetch(mobile + '/api/threads/' + thread.id + '/items', { headers })).json();
  assert.ok(history.some((item: { text?: string, queued?: boolean }) => item.queued && item.text === 'Remote message'));

  const closed = once(ws, 'close');
  assert.equal((await desktop('/devices/' + device.id, 'DELETE')).status, 200);
  await closed;
  assert.equal((await fetch(mobile + '/p/me', { headers })).status, 401);
});

test('túnel gerido exige Access assinado e credencial do aparelho, e expira o QR', { timeout: 20_000 }, async (t) => {
  const home = process.env.CLIPY_HOME!;
  const cwd = process.cwd();
  t.after(() => process.chdir(cwd));
  // O processo Node ocupa o lugar do conector. Nenhuma rota Cloudflare é criada.
  writeFileSync(join(home, 'tunnel'), 'setInterval(() => {}, 60_000)');
  process.chdir(home);
  const team = 'https://clipy-test.cloudflareaccess.com';
  const hostname = 'mobile.example.com';
  const audience = 'a'.repeat(64);
  const remotePort = await freePort();
  Object.assign(process.env, {
    CLIPY_PHONE_TUNNEL_PORT: String(remotePort),
    CLIPY_PHONE_TUNNEL_URL: 'https://' + hostname,
    CLIPY_PHONE_ACCESS_TEAM: team,
    CLIPY_PHONE_ACCESS_AUD: audience,
    CLIPY_PHONE_CLOUDFLARED: process.execPath,
    CLIPY_PHONE_TUNNEL_TOKEN_FILE: join(home, 'unused-token'),
  });
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const fetchOriginal = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (url: string, init?: RequestInit) => url === team + '/cdn-cgi/access/certs'
    ? Promise.resolve(Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'pair-test', alg: 'RS256' }] }))
    : fetchOriginal(url, init));
  const jwt = (overwrite: Record<string, unknown> = {}) => {
    const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url');
    const header = encode({ alg: 'RS256', kid: 'pair-test' });
    const claims = encode({ iss: team, aud: [audience], sub: 'owner', email: 'test@example.com', exp: Math.floor(Date.now() / 1000) + 90, ...overwrite });
    const data = header + '.' + claims;
    return data + '.' + sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url');
  };
  const { startServer } = await import('../src/index.ts');
  const { stopPhone } = await import('../src/phone.ts');
  await stopPhone();
  const server = await startServer({ port: 0 });
  t.after(server.close);
  assert.deepEqual(server.server.address(), { address: '127.0.0.1', family: 'IPv4', port: Number(new URL(server.url).port) });
  assert.equal((await http(server.url + '/api/phone-access', { Host: hostname })).status, 403);
  const desktop = (path: string, method = 'GET', body?: object) => fetch(server.url + '/api/phone-access' + path, {
    method, body: body && JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'X-Clipy': '1' },
  });
  const enabled = await (await desktop('', 'POST', { enabled: true })).json();
  assert.ok(enabled.urls.some((route: { kind: string }) => route.kind === 'cloudflare'), JSON.stringify(enabled));
  const mobile = (path: string, headers: Record<string, string> = {}, body?: object) => http(
    `http://127.0.0.1:${remotePort}` + path,
    { Host: hostname, 'Content-Type': 'application/json', 'X-Clipy': '1', ...headers },
    body,
  );
  assert.equal((await mobile('/p/me')).status, 403);
  assert.equal((await mobile('/p/me', { Host: 'localhost' })).status, 421);
  assert.equal((await mobile('/p/me', { Origin: 'https://unrelated.example.com' })).status, 403);
  for (const invalid of [jwt({ aud: ['other'] }), jwt({ iss: 'wrong' }), jwt({ exp: 1 }), jwt().replace(/\.[^.]+$/, '.invalid')]) {
    assert.equal((await mobile('/p/me', { 'Cf-Access-Jwt-Assertion': invalid })).status, 403);
  }
  const access = { 'Cf-Access-Jwt-Assertion': jwt() };
  assert.equal((await mobile('/p/me', access)).status, 401);
  const pair = async () => (await desktop('/pair', 'POST')).json();
  const expired = await pair();
  const clock = t.mock.method(Date, 'now', () => expired.expiresAt);
  try {
    assert.equal((await mobile('/p/claim', { 'Cf-Access-Jwt-Assertion': jwt() }, { code: expired.code })).status, 403);
  } finally { clock.mock.restore(); }
  const stale = await pair();
  const current = await pair();
  assert.equal((await mobile('/p/claim', access, { code: stale.code })).status, 403);
  const route = current.links.find((link: { kind: string }) => link.kind === 'cloudflare');
  assert.equal(route.app, await QRCode.toString(`clipy://pair?u=${encodeURIComponent('https://' + hostname)}&c=${current.code}&a=${encodeURIComponent(team)}`,
    { type: 'svg', margin: 1, color: { dark: '#0f0e0c', light: '#f2ede3' } }));
  assert.equal((await mobile('/p/claim', { ...access, 'X-Clipy': '' }, { code: current.code })).status, 403);
  const claim = await mobile('/p/claim', access, { code: current.code });
  assert.equal(claim.status, 200);
  const result = await claim.json();
  assert.equal(result.session, true);
  assert.equal(result.token, undefined);
  const cookie = claim.headers.get('set-cookie')!;
  assert.match(cookie, /^__Host-clipy_phone=[\w-]+; Path=\/; HttpOnly; Secure; SameSite=Strict;/);
  const session = { ...access, Cookie: cookie.split(';')[0] };
  assert.equal((await mobile('/p/me', session)).status, 200);
  assert.equal((await mobile('/p/me', { ...session, 'Cf-Access-Jwt-Assertion': jwt({ sub: 'other' }) })).status, 401);
  assert.equal((await mobile('/api/phone-access', session)).status, 404);
  assert.equal((await mobile('/mcp', session)).status, 404);
  assert.equal((await mobile('/p/claim', access, { code: current.code })).status, 403);

  const wsUrl = `ws://127.0.0.1:${remotePort}/ws`;
  const rejected = new WebSocket(wsUrl, { headers: { Host: hostname, Cookie: session.Cookie } });
  const [error] = await once(rejected, 'error');
  assert.match(String(error), /401/);
  const ws = new WebSocket(wsUrl, { headers: { Host: hostname, ...session } });
  t.after(() => ws.terminate());
  const [snapshot] = await once(ws, 'message');
  assert.equal(JSON.parse(snapshot.toString()).type, 'snapshot');
  const closed = once(ws, 'close');
  assert.equal((await desktop('/devices/' + result.device.id, 'DELETE')).status, 200);
  await closed;
  assert.equal((await mobile('/p/me', session)).status, 401);
  assert.equal((await desktop('', 'POST', { enabled: false })).status, 200);
  await assert.rejects(mobile('/p/me', session));
});
