import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import type { ServerEvent } from '../../shared/types.ts';
import type { WorkspaceTransport } from '../src/workspace-relay.ts';

function waitFor(ws: WebSocket, match: (event: ServerEvent) => boolean): Promise<ServerEvent> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { ws.off('message', received); reject(new Error('Expected update did not arrive.')); }, 5000);
    function received(data: Buffer) {
      const event = JSON.parse(data.toString()) as ServerEvent;
      if (match(event)) {
        clearTimeout(timer);
        ws.off('message', received);
        resolve(event);
      }
    }
    ws.on('message', received);
  });
}

test('linked Desktop shares host history, live messages, and settings and can reconnect with the same session', { timeout: 30_000 }, async (t) => {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = (probe.address() as { port: number }).port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  process.env.CLIPY_HOME = mkdtempSync(join(tmpdir(), 'clipy-desktop-link-'));
  process.env.CLIPY_PHONE_PORT = String(port);
  process.env.CLIPY_PHONE_PRIVATE_ORIGIN = 'http://10.55.12.7:' + port;

  const { startServer } = await import('../src/index.ts');
  const { db } = await import('../src/store.ts');
  const { newAgent } = await import('../src/seed.ts');
  const { send } = await import('../src/runtime.ts');
  let session: WorkspaceTransport | null = null;
  const host = await startServer({ port: 0, workspace: () => session });
  t.after(host.close);
  const headers = { 'Content-Type': 'application/json', 'X-Clipy': '1' };
  const api = (path: string, method = 'GET', body?: object) => fetch(host.url + path, { method, headers, body: body && JSON.stringify(body) });

  db.profile.onboarded = true;
  db.settings.parallelThreads = 0;
  db.settings.fontSize = 14;
  const agent = newAgent({ name: 'Shared agent', cwd: process.env.CLIPY_HOME, memory: false });
  const thread = send(agent.id, 'Earlier message from the laptop');
  assert.equal((await api('/api/phone-access', 'POST', { enabled: true })).status, 200);
  const invite = await (await api('/api/phone-access/desktop-invite', 'POST')).json();
  assert.match(invite.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const privateLink = invite.links.find((link: { kind: string }) => link.kind === 'private');
  const url = new URL(privateLink.invite);
  assert.equal(url.pathname, '/connect/');
  assert.equal(new URLSearchParams(url.hash.slice(1)).get('host'), privateLink.url);
  assert.ok(!privateLink.invite.includes(invite.code));

  const origin = 'http://127.0.0.1:' + port;
  const remote = (path: string, authorization?: string, body?: object) => fetch(origin + path, {
    method: body ? 'POST' : 'GET', headers: { ...headers, ...(authorization ? { Authorization: 'Bearer ' + authorization } : {}) },
    body: body && JSON.stringify(body),
  });
  assert.equal((await remote('/p/claim', undefined, { code: invite.code })).status, 403);
  const claimed = await remote('/desktop/p/claim', undefined, { code: invite.code, name: 'Second PC' });
  assert.equal(claimed.status, 200);
  const { token, device } = await claimed.json();
  assert.equal(device.kind, 'desktop');
  assert.equal((await remote('/desktop/p/claim', undefined, { code: invite.code })).status, 403);
  assert.equal((await remote('/p/me', token)).status, 401);
  assert.equal((await remote('/desktop/api/snapshot')).status, 401);
  assert.equal((await api('/linked/api/snapshot')).status, 401);
  session = { origin, token, cookies: async () => '' };

  const socket = (path: string) => {
    const ws = new WebSocket(host.url.replace('http:', 'ws:') + path, { origin: host.url });
    t.after(() => ws.terminate());
    return ws;
  };
  const laptop = socket('/ws');
  const fixed = socket('/linked/ws');
  const initial = await waitFor(fixed, (event) => event.type === 'snapshot');
  assert.ok(initial.type === 'snapshot');
  assert.equal(initial.data.settings.fontSize, 14);
  assert.ok(initial.data.agents.some((entry) => entry.id === agent.id));
  assert.ok(initial.data.threads.some((entry) => entry.id === thread.id));

  const items = '/api/threads/' + thread.id + '/items';
  const transcript = async (prefix = '') => (await api(prefix + items)).json();
  assert.deepEqual(await transcript('/linked'), await transcript());

  const isText = (text: string) => (event: ServerEvent) =>
    event.type === 'item' && event.threadId === thread.id && event.item.kind === 'user' && event.item.text === text;
  const fromFixed = waitFor(laptop, isText('Sent from the desktop'));
  const echoed = waitFor(fixed, isText('Sent from the desktop'));
  const sent = await api('/linked/api/send', 'POST', { agentId: agent.id, threadId: thread.id, text: 'Sent from the desktop' });
  assert.equal(sent.status, 200);
  assert.equal((await sent.json()).threadId, thread.id);
  await Promise.all([fromFixed, echoed]);

  const fromLaptop = waitFor(fixed, isText('Sent from the laptop'));
  assert.equal((await api('/api/send', 'POST', { agentId: agent.id, threadId: thread.id, text: 'Sent from the laptop' })).status, 200);
  await fromLaptop;
  assert.deepEqual(await transcript('/linked'), await transcript());
  assert.equal((await transcript()).length, 3);

  const syncedSettings = waitFor(laptop, (event) => event.type === 'settings' && event.settings.fontSize === 16);
  assert.equal((await api('/linked/api/settings', 'PATCH', { fontSize: 16 })).status, 200);
  await syncedSettings;
  assert.equal((await (await api('/linked/api/settings')).json()).fontSize, 16);
  assert.equal((await api('/linked/api/settings/keys', 'PUT', { name: 'OPENAI_API_KEY', value: 'blocked' })).status, 403);

  fixed.terminate();
  const restored = socket('/linked/ws');
  const again = await waitFor(restored, (event) => event.type === 'snapshot');
  assert.ok(again.type === 'snapshot' && again.data.settings.fontSize === 16);
  assert.deepEqual(await transcript('/linked'), await transcript());

  const closed = once(restored, 'close');
  assert.equal((await api('/api/phone-access/devices/' + device.id, 'DELETE')).status, 200);
  await closed;
  assert.equal((await api('/linked/api/snapshot')).status, 401);
  laptop.terminate();
});
