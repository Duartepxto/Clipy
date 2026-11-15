// O servidor do telemóvel: uma porta separada, só ligada quando o utilizador quer,
// que serve a app do telemóvel (PWA) e um subconjunto pequeno da API.
// Tudo o que não seja a app ou o emparelhamento exige a chave do aparelho.
import { existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join, normalize, resolve } from 'node:path';
import QRCode from 'qrcode';
import { WebSocketServer } from 'ws';
import type { PhoneAccess, ServerEvent, Snapshot } from '../../shared/types.ts';
import { handleApi, snapshot } from './api.ts';
import { bus } from './bus.ts';
import { captureScreen } from './screen.ts';
import { authenticate, claimPairing, createPairingCode, formatCode, listDevices, PairError } from './devices.ts';
import { sendFile } from './files.ts';
import { pendingItems, send } from './runtime.ts';
import { db, findAgent } from './store.ts';
import { hasTranscriptionKey, transcribe } from './voice.ts';

export const PHONE_PORT = Number(process.env.CLIPY_PHONE_PORT) || 8878;

/** O que o telemóvel pode pedir ao servidor. Tudo o resto responde 404. */
const ALLOWED: [string, RegExp][] = [
  ['GET', /^\/api\/threads\/[\w-]+\/items$/],
  ['POST', /^\/api\/threads\/[\w-]+\/(approve|stop|answer)$/],
  ['GET', /^\/api\/channels\/[\w-]+\/items$/],
  ['POST', /^\/api\/channels\/[\w-]+\/post$/],
  ['GET', /^\/api\/artifacts\/[\w-]+\/raw\/.*$/],
  ['POST', /^\/api\/proposals\/[\w-]+$/],
];

/** O mesmo retrato que a app do computador recebe, sem definições, chaves nem engines. */
export async function phoneSnapshot(): Promise<Omit<Snapshot, 'settings' | 'engines' | 'routines'> & { theme: string }> {
  const { settings, engines: _e, routines: _r, host, ...rest } = await snapshot();
  return { ...rest, theme: settings.theme, host: { platform: host.platform, home: '', version: host.version } };
}

const SKIP_EVENTS = new Set<ServerEvent['type']>(['settings', 'engines', 'routine', 'routine:removed', 'phone']);

/** Placas que não chegam a um telemóvel (máquinas virtuais, contentores, Bluetooth, loopback). */
const VIRTUAL = /virtual|vbox|vmware|vethernet|hyper-v|docker|wsl|bluetooth|loopback|pseudo|utun|awdl|llw|br-|veth/i;

export function lanUrls(port = PHONE_PORT): PhoneAccess['urls'] {
  const out: PhoneAccess['urls'] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    if (VIRTUAL.test(name)) continue;
    for (const i of list || []) {
      // 192.168.56.x e 192.168.99.x são as redes só-do-computador do VirtualBox e do Docker
      if (i.family !== 'IPv4' || i.internal || i.address.startsWith('169.254.') || /^192\.168\.(56|99)\./.test(i.address)) continue;
      const tailscale = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(i.address) || /tailscale/i.test(name);
      out.push({ url: `http://${i.address}:${port}`, kind: tailscale ? 'tailscale' : 'lan' });
    }
  }
  // as redes de casa primeiro; o Tailscale serve para fora de casa
  return out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'lan' ? -1 : 1));
}

export function phoneAccess(): PhoneAccess {
  return { enabled: !!phone, port: PHONE_PORT, urls: phone ? lanUrls() : [], devices: listDevices() };
}

/** Cria um código e os QR codes (um por endereço) para o telemóvel abrir já emparelhado. */
export async function createPairing(): Promise<{ code: string; display: string; expiresAt: number; apk: boolean; links: { url: string; kind: string; svg: string; app: string; apk: string }[] }> {
  const { code, expiresAt } = createPairingCode();
  const qr = (s: string) => QRCode.toString(s, { type: 'svg', margin: 1, color: { dark: '#0f0e0c', light: '#f2ede3' } });
  const links = await Promise.all(lanUrls().map(async (u) => ({
    url: u.url, kind: u.kind,
    // no navegador: a app web; na app Android: clipy://pair abre já ligada; e a APK para instalar
    svg: await qr(`${u.url}/#pair=${code}`),
    app: await qr(`clipy://pair?u=${encodeURIComponent(u.url)}&c=${code}`),
    apk: await qr(`${u.url}/clipy.apk`),
  })));
  const apk = !!phoneDirectory && existsSync(join(phoneDirectory, 'clipy.apk'));
  return { code, display: formatCode(code), expiresAt, apk, links };
}

let phone: Server | null = null;
let phoneDirectory: string | null = null;
export function setPhoneDir(dir: string | null) { phoneDirectory = dir; }
export const phoneDir = () => phoneDirectory;
let stopBus: (() => void) | null = null;

const json = (res: ServerResponse, data: unknown, status = 200) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
};
const bearer = (req: IncomingMessage, url: URL) => {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7) : url.searchParams.get('token');
};
const readBody = (req: IncomingMessage, limit = 100_000) => new Promise<any>((ok, fail) => {
  let s = '';
  req.setEncoding('utf8');
  req.on('data', (d) => { s += d; if (s.length > limit) req.destroy(); });
  req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { fail(new PairError('JSON inválido')); } });
  req.on('error', fail);
});

export async function startPhone(): Promise<void> {
  if (phone) return;
  const dir = phoneDirectory && existsSync(phoneDirectory) ? phoneDirectory : null;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'phone'}`);
    try {
      if (url.pathname === '/p/claim' && req.method === 'POST') {
        const b = await readBody(req);
        const { token, device } = claimPairing(String(b.code || ''), String(b.name || ''), req.socket.remoteAddress || 'x');
        bus.emit({ type: 'phone' });
        return json(res, { token, device, computer: db.profile.name || 'Clipy' });
      }
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/p/')) {
        const device = authenticate(bearer(req, url));
        if (!device) return json(res, { error: 'sem sessão' }, 401);
        if (url.pathname === '/p/me') return json(res, { device, name: db.profile.name, version: 1, voice: hasTranscriptionKey(), screen: db.settings.phoneScreen });
        // o ecrã do computador: só se o utilizador o deixou ver em Definições → Telemóvel
        if (url.pathname === '/p/screen' && req.method === 'GET') {
          if (!db.settings.phoneScreen) return json(res, { error: 'O ecrã está desligado. No computador: Definições → Telemóvel → Ver o ecrã no telemóvel.' }, 403);
          const jpg = await captureScreen();
          res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'Content-Length': jpg.length }).end(jpg);
          return;
        }
        // a voz do telemóvel: áudio curto (WAV) transcrito no computador, com a chave dele
        if (url.pathname === '/p/transcribe' && req.method === 'POST') return json(res, await transcribe(await readBody(req, 12_000_000)));
        if (url.pathname === '/api/snapshot' && req.method === 'GET') return json(res, await phoneSnapshot());
        if (url.pathname === '/api/pending' && req.method === 'GET') return json(res, pendingItems());
        if (url.pathname === '/api/send' && req.method === 'POST') {
          // o telemóvel só envia texto: nunca caminhos de ficheiros do computador
          const b = await readBody(req);
          const text = String(b.text || '').trim().slice(0, 20_000);
          if (!findAgent(String(b.agentId || ''))) return json(res, { error: 'agente não encontrado' }, 404);
          if (!text) return json(res, { error: 'mensagem vazia' }, 400);
          const t = send(b.agentId, text, { threadId: typeof b.threadId === 'string' ? b.threadId : null, files: [], voice: b.voice === true });
          return json(res, { threadId: t.id });
        }
        if (!ALLOWED.some(([m, re]) => m === req.method && re.test(url.pathname))) return json(res, { error: 'não permitido' }, 404);
        if (await handleApi(req, res, url)) return;
        return json(res, { error: 'não encontrado' }, 404);
      }
      if (dir && req.method === 'GET') {
        const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([\\/])+/, '');
        let f = resolve(dir, rel);
        if (!f.startsWith(resolve(dir)) || !existsSync(f) || statSync(f).isDirectory()) f = join(dir, 'index.html');
        return sendFile(res, f);
      }
      res.writeHead(404).end();
    } catch (e) {
      const status = e instanceof PairError ? e.status : 500;
      if (!res.headersSent) json(res, { error: (e as Error).message }, status);
    }
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', 'http://phone');
    if (url.pathname !== '/ws' || !authenticate(url.searchParams.get('token'))) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
  });
  wss.on('connection', async (ws) => { ws.send(JSON.stringify({ type: 'snapshot', data: await phoneSnapshot() })); });
  stopBus = bus.on((e) => {
    if (SKIP_EVENTS.has(e.type) || e.type === 'snapshot') return;
    const msg = JSON.stringify(e);
    for (const c of wss.clients) if (c.readyState === 1) c.send(msg);
  });
  server.on('close', () => { wss.close(); });

  await new Promise<void>((ok, fail) => { server.once('error', fail); server.listen(PHONE_PORT, '0.0.0.0', () => ok()); });
  phone = server;
}

export function stopPhone() {
  stopBus?.(); stopBus = null;
  if (phone) { phone.closeAllConnections?.(); phone.close(); phone = null; }
}

export const phoneRunning = () => !!phone;
