// Telemóvel de ponta a ponta contra o servidor em dev: ativar, emparelhar, autenticar e usar a API restrita.
import { WebSocket } from 'ws';
const D = process.env.B || 'http://127.0.0.1:8877';
const P = process.env.P || 'http://127.0.0.1:8878';
const H = { 'Content-Type': 'application/json', 'X-Clipy': '1' };
const call = async (base, m, p, b, tok) => {
  const r = await fetch(base + p, { method: m, headers: { ...(m === 'GET' ? {} : H), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return { s: r.status, j: await r.json().catch(() => ({})) };
};
const ok = (n, c, x = '') => console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let r = await call(D, 'POST', '/api/phone-access', { enabled: true });
ok('ativar acesso do telemóvel', r.s === 200 && r.j.enabled, JSON.stringify(r.j.urls?.map((u) => u.url)));
r = await call(D, 'POST', '/api/phone-access/pair');
ok('gerar código + QR', r.s === 200 && r.j.display && r.j.links?.[0]?.svg?.startsWith('<svg'), r.j.display);
const code = r.j.code;

ok('sem chave: API recusada', (await call(P, 'GET', '/api/snapshot')).s === 401);
ok('chave falsa: recusada', (await call(P, 'GET', '/api/snapshot', null, 'x'.repeat(32))).s === 401);
ok('código errado recusado', (await call(P, 'POST', '/p/claim', { code: 'ZZZZZZZZ', name: 'x' })).s === 403);
r = await call(P, 'POST', '/p/claim', { code, name: 'Pixel E2E' });
ok('emparelhar com o código', r.s === 200 && r.j.token, r.j.device?.name);
const tok = r.j.token;
ok('o código só serve uma vez', (await call(P, 'POST', '/p/claim', { code, name: 'x' })).s === 403);

r = await call(P, 'GET', '/api/snapshot', null, tok);
ok('snapshot do telemóvel', r.s === 200 && r.j.agents?.length > 0 && r.j.theme, `${r.j.agents?.length} agentes`);
ok('snapshot sem definições, chaves nem engines', !('settings' in r.j) && !('engines' in r.j) && !('routines' in r.j) && r.j.host.home === '');
const agent = r.j.agents.find((a) => a.name === 'Max') || r.j.agents[1];

ok('rotas fora da lista: bloqueadas', (await call(P, 'PATCH', '/api/settings', { theme: 'noite' }, tok)).s === 404
  && (await call(P, 'POST', '/api/phone-access', { enabled: false }, tok)).s === 404
  && (await call(P, 'GET', `/api/agents/${agent.id}/file?path=x`, null, tok)).s === 404
  && (await call(P, 'DELETE', `/api/agents/${agent.id}`, null, tok)).s === 404);
ok('app do telemóvel servida', (await fetch(P + '/')).status === 200 && (await (await fetch(P + '/')).text()).includes('manifest.webmanifest'));
ok('/api/ no desktop-only não vaza chaves', !JSON.stringify((await call(P, 'GET', '/api/snapshot', null, tok)).j).includes('ANTHROPIC'));

// tempo real
const events = [];
const ws = new WebSocket(`${P.replace("http", "ws")}/ws?token=${tok}`);
await new Promise((res) => ws.on('open', res));
ws.on('message', (m) => events.push(JSON.parse(m)));
await sleep(500);
ok('WebSocket envia snapshot', events[0]?.type === 'snapshot' && !('settings' in events[0].data));
const bad = new WebSocket(`${P.replace("http", "ws")}/ws?token=falsa`);
const badOk = await new Promise((res) => { bad.on('open', () => res(false)); bad.on('error', () => res(true)); bad.on('unexpected-response', () => res(true)); });
ok('WebSocket sem chave recusado', badOk);

// enviar uma mensagem e receber a resposta em tempo real
r = await call(P, 'POST', '/api/send', { agentId: agent.id, text: 'Responde apenas com a palavra TELEMOVEL.' }, tok);
ok('enviar mensagem do telemóvel', r.s === 200 && r.j.threadId);
const sentFiles = await call(P, 'POST', '/api/send', { agentId: agent.id, text: 'Anexo? Responde OK.', files: ['C:\Windows\win.ini'] }, tok);
const filesItems = (await call(P, 'GET', `/api/threads/${sentFiles.j.threadId}/items`, null, tok)).j;
ok('o telemóvel não anexa ficheiros do computador', sentFiles.s === 200 && filesItems.filter((i) => i.kind === 'user').every((i) => !i.files?.length));
const tid = r.j.threadId;
for (let i = 0; i < 40; i++) { await sleep(1500); if (events.some((e) => e.type === 'item' && e.item.kind === 'text' && /TELEMOVEL/i.test(e.item.text) && !e.item.streaming)) break; }
ok('resposta chega por WebSocket', events.some((e) => e.type === 'item' && e.threadId === tid && e.item.kind === 'text' && /TELEMOVEL/i.test(e.item.text)));
r = await call(P, 'GET', `/api/threads/${tid}/items`, null, tok);
ok('histórico da conversa', r.s === 200 && r.j.some((i) => i.kind === 'user'));

// pergunta com opções: o agente chama clipy_ask_user, o telemóvel responde
await call(D, 'PATCH', `/api/agents/${agent.id}`, { approvals: 'auto' });
r = await call(P, 'POST', '/api/send', { agentId: agent.id, threadId: tid, text: 'Usa a ferramenta clipy_ask_user para me perguntares "Cor favorita?" com as opções Azul e Verde. Depois diz só a cor que eu escolher.' }, tok);
let q = null;
for (let i = 0; i < 40 && !q; i++) { await sleep(1500); const p = await call(P, 'GET', '/api/pending', null, tok); q = p.j.find?.((x) => x.item.kind === 'question') || null; }
ok('pergunta aparece nos pendentes do telemóvel', !!q, q?.item.title);
if (q) {
  r = await call(P, 'POST', `/api/threads/${q.threadId}/answer`, { itemId: q.item.id, answer: 'Verde' }, tok);
  ok('responder à pergunta', r.s === 200);
  let got = false;
  for (let i = 0; i < 40 && !got; i++) { await sleep(1500); const it = (await call(P, 'GET', `/api/threads/${q.threadId}/items`, null, tok)).j; got = it.some((x) => x.kind === 'text' && /verde/i.test(x.text)); }
  ok('o agente usou a resposta', got);
}

// aprovação a partir do telemóvel
await call(D, 'PATCH', `/api/agents/${agent.id}`, { approvals: 'ask' });
r = await call(P, 'POST', '/api/send', { agentId: agent.id, threadId: tid, text: 'Cria o ficheiro tel_ok.txt na tua pasta com o texto ola.' }, tok);
let ap = null;
for (let i = 0; i < 40 && !ap; i++) { await sleep(1500); const p = await call(P, 'GET', '/api/pending', null, tok); ap = p.j.find?.((x) => x.item.kind === 'approval') || null; }
ok('aprovação aparece nos pendentes do telemóvel', !!ap, ap?.item.title);
if (ap) {
  r = await call(P, 'POST', `/api/threads/${ap.threadId}/approve`, { itemId: ap.item.id, decision: 'allow' }, tok);
  ok('aprovar do telemóvel', r.s === 200);
}
await sleep(12000);

// revogar
r = await call(D, 'GET', '/api/phone-access');
const dev = r.j.devices.find((d) => d.name === 'Pixel E2E');
ok('aparelho listado no computador', !!dev && dev.lastSeen);
r = await call(D, 'DELETE', `/api/phone-access/devices/${dev.id}`);
ok('revogar aparelho', r.s === 200);
await sleep(300);
ok('chave revogada deixa de valer', (await call(P, 'GET', '/api/snapshot', null, tok)).s === 401);
r = await call(D, 'POST', '/api/phone-access', { enabled: false });
ok('desligar o acesso fecha a porta', r.j.enabled === false && (await fetch(P + '/').then(() => false).catch(() => true)));
ws.close();
console.log('fim');
