// Servidor local do Clipy: API, WebSocket, MCP para os agentes e a app.
import { existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { appSnapshot, handleApi } from './api.ts';
import { cachedEngines, detectEngines } from './engines/index.ts';
import { bus } from './bus.ts';
import { sendFile } from './files.ts';
import { attachBrowser, closeBrowserTools } from './browser.ts';
import { handleMcp } from './mcp.ts';
import { setPhoneDir, startPhone, stopPhone } from './phone.ts';
import { startRoutines, stopRoutines } from './routines.ts';
import { handleHook } from './hooks.ts';
import { setVault, type Vault } from './logins.ts';
import { tidyIfDue } from './memory-tidy.ts';
import { resetServers, stopAllServers } from './servers.ts';
import { attachTerminal, closeTerminals } from './terminal.ts';
import { sweepResults } from './trim.ts';
import { startWakes, stopWakes } from './wakes.ts';
import { startPush } from './push.ts';
import { checkStalls, setMcpBase, shutdown, sweepArchive, workspaceIdle } from './runtime.ts';
import { ensureCentral } from './seed.ts';
import { ensureAllMemory, sweepAllExpired } from './memory.ts';
import { recoverAfterRestart } from './requests.ts';
import { db, HOME, save, workspaceStamp } from './store.ts';

import { workspaceRelay, type WorkspaceTransport } from './workspace-relay.ts';
import { setCapturer, type Capturer } from './screen.ts';

export { createUpdater } from './updates.ts';

export function workspaceSnapshotStamp() {
  if (!workspaceIdle()) return null;
  save(true);
  return workspaceStamp();
}
export function onWorkspaceTurnEnded(listener: () => void) {
  return bus.on((event) => { if (event.type === 'item' && event.item.kind === 'turn') listener(); });
}

export interface StartOptions { port?: number; appDir?: string | null; host?: string; phoneDir?: string | null; captureScreen?: Capturer; vault?: Vault | null; workspace?: () => WorkspaceTransport | null }

const ALLOWED_ORIGIN = /^(https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?|file:\/\/|null)$/;

export async function startServer(o: StartOptions = {}): Promise<{ url: string; server: Server; close: () => void }> {
  const host = '127.0.0.1';
  if (o.host && o.host !== host && o.host !== 'localhost') throw new Error('Clipy administration requires loopback.');
  const appDir = o.appDir && existsSync(o.appDir) ? o.appDir : null;
  if (o.captureScreen) setCapturer(o.captureScreen);
  if (o.vault !== undefined) setVault(o.vault);
  resetServers();
  sweepResults();
  if (db.profile.onboarded) ensureCentral();
  // agentes de versões antigas ganham a pasta memory/ e o MEMORY.md
  ensureAllMemory();
  // factos com prazo vencido saem do caderno para o arquivo (agora e de 6 em 6 horas)
  sweepAllExpired();
  const memorySweep = setInterval(sweepAllExpired, 6 * 3_600_000);
  memorySweep.unref();
  const stallTimer = setInterval(() => checkStalls(), 60_000);
  stallTimer.unref();
  const tidyTimer = setInterval(() => void tidyIfDue(), 10 * 60_000);
  tidyTimer.unref();

  const linked = workspaceRelay(o.workspace ?? (() => null));
  const localHost = (authority: string | undefined) => /^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(authority || '');
  const server = createServer(async (req, res) => {
    if (!localHost(req.headers.host)) { res.writeHead(403).end(); return; }
    const url = URL.parse(req.url || '/', `http://${host}`);
    if (!url || url.hostname !== host) { res.writeHead(400).end(); return; }
    const origin = req.headers.origin;
    if (origin && !ALLOWED_ORIGIN.test(origin)) { res.writeHead(403).end(); return; }
    try {
      if (await handleHook(req, res, url.pathname)) return;
      if (url.pathname.startsWith('/linked/')) return void (await linked.request(req, res, url));
      if (url.pathname === '/mcp' || url.pathname === '/mcp/browser') return void (await handleMcp(req, res, url.pathname.endsWith('/browser')));
      if (url.pathname.startsWith('/api/')) {
        if (await handleApi(req, res, url)) return;
        res.writeHead(404).end();
        return;
      }
      if (appDir && req.method === 'GET') {
        const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([\\/])+/, '');
        let f = resolve(appDir, rel);
        if (!f.startsWith(resolve(appDir)) || !existsSync(f) || statSync(f).isDirectory()) f = join(appDir, 'index.html');
        return sendFile(res, f);
      }
      res.writeHead(404).end();
    } catch (e) {
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' }).end(String((e as Error).message));
    }
  });

  const wss = new WebSocketServer({ noServer: true });
  const browserWss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  const terminalWss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    const origin = req.headers.origin;
    if (req.url?.startsWith('/linked/')) {
      if (!localHost(req.headers.host)) { socket.destroy(); return; }
      void linked.upgrade(req, socket, head, req.url);
      return;
    }
    const browser = /^\/ws\/browser\/([\w-]+)$/.exec(req.url || '');
    if (browser) {
      const allowed = localHost(req.headers.host) && (origin === `http://${req.headers.host}` || origin === 'http://127.0.0.1:5277');
      if (!allowed) { socket.destroy(); return; }
      browserWss.handleUpgrade(req, socket, head, (ws) => attachBrowser(browser[1], ws));
      return;
    }
    const terminal = /^\/ws\/terminal\/([\w-]+)$/.exec(req.url || '');
    if (terminal) {
      const allowed = localHost(req.headers.host) && (origin === `http://${req.headers.host}` || origin === 'http://127.0.0.1:5277');
      if (!allowed) { socket.destroy(); return; }
      terminalWss.handleUpgrade(req, socket, head, (ws) => attachTerminal(terminal[1], ws));
      return;
    }
    if (!localHost(req.headers.host) || req.url !== '/ws' || (origin && !ALLOWED_ORIGIN.test(origin))) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });
  let engineScan: ReturnType<typeof detectEngines> | undefined;
  wss.on('connection', (ws) => {
    // Onboarding needs the initial engine list. Returning users can see their team while it loads.
    const onboardedAtConnect = db.profile.onboarded;
    if (onboardedAtConnect) ws.send(JSON.stringify({ type: 'snapshot', data: appSnapshot(cachedEngines()) }));
    engineScan ??= detectEngines().finally(() => { engineScan = undefined; });
    void engineScan.then((engines) => {
      if (ws.readyState !== 1) return;
      const event = onboardedAtConnect ? { type: 'engines', engines } : { type: 'snapshot', data: appSnapshot(engines) };
      ws.send(JSON.stringify(event));
    }).catch((error) => console.error('engine discovery:', error));
  });
  bus.on((e) => {
    const msg = JSON.stringify(e);
    for (const c of wss.clients) if (c.readyState === 1) c.send(msg);
  });

  const port = await new Promise<number>((ok, fail) => {
    server.once('error', fail);
    server.listen(o.port ?? 8877, host, () => ok((server.address() as { port: number }).port));
  });
  const url = `http://${host}:${port}`;
  setMcpBase(url);
  // depois de fechar o Clipy: fila, pedidos entre agentes e aprovações voltam a estar certos
  recoverAfterRestart();
  startRoutines();
  startWakes();
  startPush();
  setPhoneDir(o.phoneDir ?? process.env.CLIPY_PHONE_DIR ?? (appDir ? join(appDir, '..', 'phone') : null));
  if (db.settings.phoneAccess) startPhone().catch((e) => console.error('phone:', (e as Error).message));
  sweepArchive();
  const sweep = setInterval(sweepArchive, 3_600_000);
  return {
    url, server,
    close: () => { clearInterval(sweep); clearInterval(tidyTimer); stopRoutines(); stopWakes(); void stopPhone(); shutdown(); stopAllServers(); closeTerminals(); for (const client of terminalWss.clients) client.terminate(); terminalWss.close(); closeBrowserTools(); save(true); for (const client of browserWss.clients) client.terminate(); browserWss.close(); wss.close(); linked.close(); server.close(); },
  };
}

// `node server/src/index.ts` arranca o servidor de desenvolvimento
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const s = await startServer({ port: Number(process.env.CLIPY_PORT) || 8877, appDir: process.env.CLIPY_APP_DIR || null });
  console.log(`Clipy running at ${s.url} · data in ${HOME}`);
  const bye = () => { s.close(); process.exit(0); };
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
}
