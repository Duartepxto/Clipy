// O servidor do telemóvel: uma porta separada, só ligada quando o utilizador quer,
// que serve a app do telemóvel (PWA) e um subconjunto pequeno da API.
// Tudo o que não seja a app ou o emparelhamento exige a chave do aparelho.
import type { ChildProcess } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import QRCode from 'qrcode';
import { WebSocketServer, type WebSocket } from 'ws';
import type { PhoneAccess, ServerEvent, Snapshot } from '../../shared/types.ts';
import { handleApi, snapshotData } from './api.ts';
import { bus } from './bus.ts';
import { attachBrowser } from './browser.ts';
import { desktopApi, desktopEvent, desktopSnapshot, workspaceEngines } from './desktop-access.ts';
import { captureScreen } from './screen.ts';
import { authenticate, claimPairing, createPairingCode, formatCode, listDevices, PairError, clearPairingCodes } from './devices.ts';
import { isShareablePath, safeJoin, sendFile } from './files.ts';
import { accessVerifier, phoneTunnelConfig, runPhoneTunnel } from './phone-tunnel.ts';
import { pendingItems, send } from './runtime.ts';
import { db, findAgent, findThread, save } from './store.ts';
import { HttpError } from './util.ts';
import { phoneAgent, redactEvent } from './redact.ts';
import { handleHook } from './hooks.ts';
import { attachLive, closeLive, dropNative } from './phone-live.ts';
import { answerFromAlert, pushAll, vapidPublicKey } from './push.ts';
import { hasTranscriptionKey, transcribe } from './voice.ts';

export const PHONE_PORT = Number(process.env.CLIPY_PHONE_PORT) || 8878;

/** O que o telemóvel pode pedir ao servidor. Tudo o resto responde 404. */
const ALLOWED: [string, RegExp][] = [
  ['GET', /^\/api\/threads\/[\w-]+\/items$/],
  ['POST', /^\/api\/threads\/[\w-]+\/(approve|stop|answer|aside|background\/stop)$/],
  ['POST', /^\/api\/threads\/[\w-]+\/queue\/(?:resume|[\w-]+\/now)$/],
  ['DELETE', /^\/api\/threads\/[\w-]+\/queue\/[\w-]+$/],
  ['GET', /^\/api\/channels\/[\w-]+\/items$/],
  ['POST', /^\/api\/channels\/[\w-]+\/post$/],
  ['GET', /^\/api\/artifacts\/[\w-]+\/raw\/.*$/],
  ['POST', /^\/api\/proposals\/[\w-]+$/],
];

/** O mesmo retrato que a app do computador recebe, sem definições, chaves nem engines. */
export function phoneSnapshot(): Omit<Snapshot, 'settings' | 'engines' | 'routines' | 'projects' | 'servers' | 'wakes' | 'logins'> & { theme: string } {
  const { host, agents, ...rest } = snapshotData();
  const threads = rest.threads.map((t) => (t.worktree ? { ...t, worktree: { ...t.worktree, path: '', repo: '' } } : t));
  return { ...rest, threads, agents: agents.map(phoneAgent), theme: db.settings.theme, host: { ...host, home: '' } };
}

const SKIP_EVENTS = new Set<ServerEvent['type']>(['settings', 'engines', 'routine', 'routine:removed', 'project', 'project:removed', 'server', 'server:removed', 'wakes', 'logins']);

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

const PHONE_BIND = process.env.CLIPY_PHONE_BIND || '0.0.0.0';
const privateOrigin = () => URL.parse(process.env.CLIPY_PHONE_PRIVATE_ORIGIN?.trim() || '');
const requestOrigin = (host: string | undefined) => {
  const origin = privateOrigin();
  return origin?.protocol === 'https:' && origin.host === host ? origin.origin : `http://${host}`;
};

function pairingUrls(): PhoneAccess['urls'] {
  const urls = phone ? lanUrls().filter((link) => PHONE_BIND === '0.0.0.0' || new URL(link.url).hostname === PHONE_BIND) : [];
  if (connector?.pid && tunnelConfig) urls.unshift({ url: tunnelConfig.origin.origin, kind: 'cloudflare' });
  if (!phone) return urls;
  const configured = process.env.CLIPY_PHONE_PRIVATE_ORIGIN?.trim();
  if (!configured || !/^https?:\/\/[^/?#\\]+\/?$/i.test(configured)) return urls;
  const origin = URL.parse(configured);
  if (!origin || origin.username || origin.password) return urls;
  if (origin.protocol === 'http:') {
    const host = origin.hostname;
    const privateIPv4 = isIPv4(host) && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(host);
    if (!privateIPv4 || Number(origin.port) !== PHONE_PORT) return urls;
  }
  const existing = urls.find((link) => link.url === origin.origin);
  if (existing) existing.kind = 'private';
  else urls.push({ url: origin.origin, kind: 'private' });
  return urls;
}

/** Endereços por onde outro programa pode chamar um webhook (o túnel da Cloudflare pede sessão, por isso não serve). */
export const hookBases = () => pairingUrls().filter((u) => u.kind !== 'cloudflare').map((u) => u.url);

export function phoneAccess(): PhoneAccess {
  return { enabled: !!phone, port: PHONE_PORT, urls: pairingUrls(), devices: listDevices(), tunnelError };
}

/** Cria um código e os QR codes (um por endereço) para o telemóvel abrir já emparelhado. */
export async function createPairing(): Promise<{ code: string; display: string; expiresAt: number; apk: boolean; links: { url: string; kind: string; svg: string; app: string; apk: string }[] }> {
  const { code, expiresAt } = createPairingCode();
  const qr = (s: string) => QRCode.toString(s, { type: 'svg', margin: 1, color: { dark: '#0f0e0c', light: '#f2ede3' } });
  const links = await Promise.all(pairingUrls().map(async (u) => ({
    url: u.url, kind: u.kind,
    // no navegador: a app web; na app Android: clipy://pair abre já ligada; e a APK para instalar
    svg: await qr(u.kind === 'cloudflare' ? `${u.url}/` : `${u.url}/#pair=${code}`),
    app: await qr(`clipy://pair?u=${encodeURIComponent(u.url)}&c=${code}${u.kind === 'cloudflare' ? '&a=' + encodeURIComponent(tunnelConfig!.team) : ''}`),
    apk: await qr(`${u.url}/clipy.apk`),
  })));
  const apk = !!phoneDirectory && existsSync(join(phoneDirectory, 'clipy.apk'));
  return { code, display: formatCode(code), expiresAt, apk, links };
}

export function createDesktopInvite() {
  const urls = pairingUrls();
  if (!urls.length) return null;
  const { code, expiresAt } = createPairingCode('desktop');
  return { code: formatCode(code), expiresAt, links: urls.map(({ url, kind }) => {
    const params = new URLSearchParams({ host: url });
    if (kind === 'cloudflare' && tunnelConfig) params.set('access', tunnelConfig.team);
    return { url, kind, invite: 'https://clipy-86f.pages.dev/connect/#' + params };
  }) };
}

let phone: Server | null = null;
let remotePhone: Server | null = null;
let connector: ChildProcess | null = null;
let tunnelConfig: ReturnType<typeof phoneTunnelConfig> = null;
let tunnelError: string | undefined;
let starting: Promise<void> | null = null;
const closeListeners = new Map<Server, () => void>();
let phoneDirectory: string | null = null;
export function setPhoneDir(dir: string | null) { phoneDirectory = dir; }
export const phoneDir = () => phoneDirectory;

const json = (res: ServerResponse, data: unknown, status = 200) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
};
const cookieName = '__Host-clipy_phone';

function bearer(req: IncomingMessage, url: URL, remote: boolean) {
  if (remote) return /(?:^|;\s*)__Host-clipy_phone=([A-Za-z0-9_-]+)(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7) : url.searchParams.get('token');
}
const readBody = (req: IncomingMessage, limit = 100_000) => new Promise<any>((ok, fail) => {
  let s = '';
  req.setEncoding('utf8');
  req.on('data', (d) => { s += d; if (s.length > limit) req.destroy(); });
  req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { fail(new PairError('invalid JSON')); } });
  req.on('error', fail);
});

function mobileListener(config: ReturnType<typeof phoneTunnelConfig> = null) {
  const checkAccess = config && accessVerifier(config);
  const remote = !!config;
  const dir = phoneDirectory && existsSync(phoneDirectory) ? phoneDirectory : null;
  const server = createServer({ headersTimeout: 10_000, requestTimeout: 30_000 }, async (req, res) => {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const url = URL.parse(req.url || '/', 'http://phone');
      if (!url || url.origin !== 'http://phone') return json(res, { error: 'invalid URL' }, 400);
      const desktop = url.pathname.startsWith('/desktop/');
      if (desktop) url.pathname = url.pathname.slice('/desktop'.length);
      const kind = desktop ? 'desktop' : 'phone';
      const origin = config?.origin.origin || requestOrigin(req.headers.host);
      if (req.headers.origin && req.headers.origin !== origin) return json(res, { error: 'request refused' }, 403);
      if (!config && url.pathname.startsWith('/hook/') && await handleHook(req, res, url.pathname)) return;
      let identity: Awaited<ReturnType<NonNullable<typeof checkAccess>>> = null;
      if (checkAccess) {
        if (req.headers.host !== config?.origin.host) return json(res, { error: 'invalid host' }, 421);
        identity = await checkAccess(req.headers['cf-access-jwt-assertion']);
        if (!identity) return json(res, { error: 'Cloudflare Access session required' }, 403);
        if (req.method === 'POST' && req.headers['x-clipy'] !== '1') return json(res, { error: 'request refused' }, 403);
      }
      if (desktop && url.pathname === '/p/access' && req.method === 'GET') {
        // The linked app uses this same-origin redirect target to finish Cloudflare sign-in.
        return json(res, { workspace: true });
      }
      if (desktop && req.method !== 'GET' && req.headers['x-clipy'] !== '1') return json(res, { error: 'request refused' }, 403);
      if (url.pathname === '/p/claim' && req.method === 'POST') {
        const b = await readBody(req);
        const { token, device } = claimPairing(String(b.code || ''), String(b.name || ''), identity?.subject || req.socket.remoteAddress || 'local',
          config ? { audience: config.audience, subject: identity!.subject } : undefined, kind);
        bus.emit({ type: 'phone' });
        if (remote && !desktop) res.setHeader('Set-Cookie', `${cookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000`);
        return json(res, { ...(remote && !desktop ? { session: true } : { token }), device, computer: db.profile.name || 'Clipy' });
      }
      // Allow/Deny tocado num aviso: o service worker não tem a sessão, tem a chave que veio cifrada no aviso
      if (!desktop && url.pathname === '/p/alert' && req.method === 'POST') {
        const b = await readBody(req, 2_000);
        const r = answerFromAlert(b.reply, b.decision);
        return r ? json(res, r) : json(res, { error: 'This alert can no longer be answered.' }, 410);
      }
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/p/')) {
        const token = desktop ? /^Bearer ([A-Za-z0-9_-]+)$/.exec(req.headers.authorization || '')?.[1] : bearer(req, url, remote);
        const device = authenticate(token, config ? { audience: config.audience, subject: identity!.subject } : undefined, kind);
        if (!device) return json(res, { error: 'no session' }, 401);
        if (desktop && url.pathname === '/p/me') return json(res, { device, name: db.profile.name });
        if (!desktop && url.pathname === '/p/me') return json(res, { device, name: db.profile.name, version: 1, voice: hasTranscriptionKey(), screen: db.settings.phoneScreen });
        // o ecrã do computador: só se o utilizador o deixou ver em Definições → Telemóvel
        if (!desktop && url.pathname === '/p/screen' && req.method === 'GET') {
          if (!db.settings.phoneScreen) return json(res, { error: 'The screen is off. On your computer: Settings → Phone → Show the screen on the phone.' }, 403);
          const jpg = await captureScreen();
          res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'Content-Length': jpg.length }).end(jpg);
          return;
        }
        // a voz do telemóvel: áudio curto (WAV) transcrito no computador, com a chave dele
        if (!desktop && url.pathname === '/p/transcribe' && req.method === 'POST') return json(res, await transcribe(await readBody(req, 12_000_000)));
        if (!desktop && url.pathname === '/api/snapshot' && req.method === 'GET') return json(res, phoneSnapshot());
        if (url.pathname === '/api/pending' && req.method === 'GET') return json(res, pendingItems());
        if (url.pathname === '/api/send' && req.method === 'POST') {
          // o telemóvel só envia texto: nunca caminhos de ficheiros do computador
          const b = await readBody(req);
          const text = String(b.text || '').trim().slice(0, 20_000);
          if (!findAgent(String(b.agentId || ''))) return json(res, { error: 'agent not found' }, 404);
          if (!text) return json(res, { error: 'empty message' }, 400);
          if (desktop && b.threadId && findThread(String(b.threadId))?.agentId !== b.agentId) return json(res, { error: 'Conversation not found.' }, 404);
          const t = send(b.agentId, text, { threadId: typeof b.threadId === 'string' ? b.threadId : null, files: [], voice: b.voice === true, interrupt: desktop && b.interrupt === true, queue: b.queue === true });
          return json(res, { threadId: t.id });
        }
        // a app Android deixa este pedido aberto, mesmo fechada: estado da equipa e avisos
        if (!desktop && url.pathname === '/p/live') {
          if (req.method === 'GET') { attachLive(device.id, res, Number(url.searchParams.get('since')) || 0); return; }
          if (req.method === 'POST') { dropNative(device.id); return json(res, { on: false }); }
        }
        // avisos com a app fechada: este telemóvel liga/desliga a sua subscrição de push
        if (!desktop && url.pathname === '/p/push') {
          const rec = db.devices.find((d) => d.id === device.id);
          if (!rec) return json(res, { error: 'no session' }, 401);
          if (req.method === 'GET') return json(res, { key: vapidPublicKey(), on: !!rec.push });
          if (req.method === 'POST') {
            const b = await readBody(req);
            const sub = b.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
            if (!sub) { delete rec.push; save(); return json(res, { on: false }); }
            const ok = typeof sub.endpoint === 'string' && /^https:\/\//.test(sub.endpoint) && sub.endpoint.length < 2000 && typeof sub.keys?.p256dh === 'string' && typeof sub.keys?.auth === 'string';
            if (!ok) return json(res, { error: 'invalid subscription' }, 400);
            rec.push = { endpoint: sub.endpoint as string, keys: { p256dh: sub.keys!.p256dh as string, auth: sub.keys!.auth as string } };
            save();
            void pushAll({ title: 'Clipy', body: 'Alerts are on. You’ll hear from your agents here.', tag: 'push-on' });
            return json(res, { on: true });
          }
        }
        if (desktop) { await desktopApi(req, res, url); return; }
        if (!ALLOWED.some(([m, re]) => m === req.method && re.test(url.pathname))) return json(res, { error: 'not allowed' }, 404);
        if (remote && url.pathname.startsWith('/api/artifacts/')) {
          const [, id, file] = /^\/api\/artifacts\/([\w-]+)\/raw\/([^/]+)$/.exec(url.pathname) || [];
          const path = db.artifacts.find((artifact) => artifact.id === id)?.path;
          if (!path || !isShareablePath(path) || decodeURIComponent(file) !== path.split(/[\\/]/).pop()) return json(res, { error: 'artifact not found' }, 404);
          res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'");
          return sendFile(res, path);
        }
        if (await handleApi(req, res, url)) return;
        return json(res, { error: 'not found' }, 404);
      }
      if (!desktop && dir && req.method === 'GET') {
        const rel = decodeURIComponent(url.pathname);
        if (rel === '/') return sendFile(res, join(dir, 'index.html'));
        if (/^\/(assets\/[\w.-]+|[\w-]+\.(js|svg|png|webmanifest|ico|apk))$/.test(rel)) {
          const f = safeJoin(dir, rel.slice(1));
          if (f && existsSync(f) && statSync(f).isFile()) return sendFile(res, f);
        }
      }
      res.writeHead(404).end();
    } catch (e) {
      const status = e instanceof PairError || e instanceof HttpError ? e.status : 500;
      if (!res.headersSent && !res.destroyed) json(res, { error: status === 500 && remote ? 'Phone request failed' : (e as Error).message }, status);
    }
  });

  server.maxConnections = 64;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  const connectedDevices = new Map<WebSocket, { id: string; desktop: boolean; browser: boolean }>();
  server.on('upgrade', async (req, socket, head) => {
    const reject = () => socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    socket.on('error', () => socket.destroy());
    const url = URL.parse(req.url || '/', 'http://phone');
    const browser = /^\/desktop\/ws\/browser\/([\w-]+)$/.exec(url?.pathname || '');
    const desktop = url?.pathname === '/desktop/ws' || !!browser;
    if (url?.origin !== 'http://phone' || (!desktop && url.pathname !== '/ws') ||
        (req.headers.origin && req.headers.origin !== (config?.origin.origin || requestOrigin(req.headers.host))) ||
        (config && req.headers.host !== config.origin.host)) return reject();
    const identity = checkAccess ? await checkAccess(req.headers['cf-access-jwt-assertion']) : null;
    if (socket.destroyed || !server.listening) return socket.destroy();
    if (remote && !identity) return reject();
    const token = desktop ? /^Bearer ([A-Za-z0-9_-]+)$/.exec(req.headers.authorization || '')?.[1] : bearer(req, url, remote);
    const device = authenticate(token, config ? { audience: config.audience, subject: identity!.subject } : undefined, desktop ? 'desktop' : 'phone');
    if (!device) return reject();
    wss.handleUpgrade(req, socket, head, (ws) => {
      connectedDevices.set(ws, { id: device.id, desktop, browser: !!browser });
      const expiry = identity && setTimeout(() => ws.terminate(), Math.min(2_147_483_647, Math.max(0, identity.expiresAt - Date.now())));
      ws.once('close', () => { connectedDevices.delete(ws); if (expiry) clearTimeout(expiry); });
      ws.on('error', () => ws.terminate());
      if (browser) { attachBrowser(browser[1], ws, false); return; }
      const data = desktop ? desktopSnapshot() : phoneSnapshot();
      ws.send(JSON.stringify({ type: 'snapshot', data }));
      if (desktop) void workspaceEngines().then((engines) => {
        if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'engines', engines }));
      }).catch(() => {});
    });
  });
  const stopBus = bus.on((e) => {
    if (e.type === 'phone') {
      const active = new Set(db.devices.map((device) => device.id));
      for (const [ws, session] of connectedDevices) if (!active.has(session.id)) ws.terminate();
      return;
    }
    if (e.type === 'snapshot') return;
    const event = desktopEvent(e);
    const desktopMessage = event && JSON.stringify(event);
    const phoneMessage = SKIP_EVENTS.has(e.type) ? null : JSON.stringify(redactEvent(e, phoneAgent));
    for (const [ws, session] of connectedDevices) {
      if (session.browser) continue;
      const message = session.desktop ? desktopMessage : phoneMessage;
      if (ws.bufferedAmount > 1_000_000) ws.terminate();
      else if (message && ws.readyState === 1) ws.send(message);
    }
  });
  closeListeners.set(server, () => {
    stopBus();
    for (const ws of wss.clients) ws.terminate();
    wss.close();
    server.close();
    server.closeAllConnections();
  });
  return server;
}

function closeListener(server: Server | null) {
  if (!server) return;
  closeListeners.get(server)?.();
  closeListeners.delete(server);
}

function listen(server: Server, port: number, host: string) {
  return new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(port, host, () => { server.off('error', fail); ok(); });
  });
}

export function startPhone(): Promise<void> {
  if (starting) return starting;
  if (phone) return Promise.resolve();
  starting = (async () => {
    const local = mobileListener();
    try {
      await listen(local, PHONE_PORT, PHONE_BIND);
      phone = local;
    } catch (e) {
      closeListener(local);
      throw e;
    }
    tunnelError = undefined;
    try {
      tunnelConfig = phoneTunnelConfig();
      if (!tunnelConfig) return;
      remotePhone = mobileListener(tunnelConfig);
      await listen(remotePhone, tunnelConfig.port, '127.0.0.1');
      const child = runPhoneTunnel(tunnelConfig);
      connector = child;
      const failed = () => {
        if (connector !== child) return;
        connector = null;
        closeLive();
  closeListener(remotePhone);
        remotePhone = null;
        tunnelError = 'Cloudflare connector stopped. Check the configuration and turn phone access off and on.';
      };
      child.once('exit', failed);
      child.once('error', failed);
      await new Promise<void>((ok) => { child.once('spawn', ok); child.once('error', ok); });
    } catch {
      closeListener(remotePhone);
      remotePhone = null;
      tunnelError = 'Could not start the Cloudflare listener or connector. Check the tunnel settings and local port.';
    }
  })().finally(() => { starting = null; });
  return starting;
}

export async function stopPhone() {
  if (starting) await starting.catch(() => undefined);
  clearPairingCodes();
  const child = connector;
  connector = null;
  child?.kill();
  closeListener(remotePhone);
  remotePhone = null;
  closeListener(phone);
  phone = null;
  tunnelConfig = null;
  tunnelError = undefined;
}

export const phoneRunning = () => !!phone;
