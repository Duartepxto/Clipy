import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import WebSocket, { WebSocketServer, type RawData } from 'ws';

export interface WorkspaceTransport {
  origin: string;
  token: string;
  cookies(): Promise<string>;
}

export function workspaceRelay(session: () => WorkspaceTransport | null) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  const jsonError = (res: ServerResponse, code: number, error: string) =>
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ error }));

  async function request(req: IncomingMessage, res: ServerResponse, url: URL) {
    const link = session();
    if (!link) { jsonError(res, 401, 'Open your linked workspace first.'); return; }
    if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) {
      jsonError(res, 403, 'Request refused.'); return;
    }
    if (!url.pathname.startsWith('/linked/api/') || (req.method !== 'GET' && req.headers['x-clipy'] !== '1')) {
      jsonError(res, 403, 'Request refused.'); return;
    }
    const abort = new AbortController();
    res.once('close', () => abort.abort());
    try {
      const target = new URL('/desktop' + url.pathname.slice('/linked'.length) + url.search, link.origin);
      const headers = {
        Authorization: 'Bearer ' + link.token,
        'X-Clipy': '1',
        'Content-Type': 'application/json',
        Cookie: await link.cookies(),
      };
      const init = { method: req.method, headers, redirect: 'manual', signal: AbortSignal.any([abort.signal, AbortSignal.timeout(90_000)]) } satisfies RequestInit;
      let body: string | undefined;
      if (req.method !== 'GET') {
        body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 2_000_000) { jsonError(res, 413, 'Request is too large.'); return; }
        }
      }
      const response = await fetch(target, { ...init, body });
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        jsonError(res, 401, 'Reconnect to your workspace and sign in again.');
        return;
      }
      const forwardedHeaders: Record<string, string> = {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Type': response.headers.get('content-type') || 'application/octet-stream',
        'Content-Security-Policy': "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'",
      };
      res.writeHead(response.status, forwardedHeaders);
      if (response.body) await pipeline(Readable.from(response.body as unknown as AsyncIterable<Uint8Array>), res);
      else res.end();
    } catch {
      if (!res.headersSent && !res.destroyed) jsonError(res, 503, 'The linked computer is offline. Check its network connection.');
    }
  }

  async function upgrade(req: IncomingMessage, socket: Duplex, head: Buffer, path: string) {
    const link = session();
    if (!link || req.headers.origin !== `http://${req.headers.host}` ||
        !/^\/linked\/ws(?:\/browser\/[\w-]+)?$/.test(path)) { socket.destroy(); return; }
    const target = new URL('/desktop' + path.slice('/linked'.length), link.origin);
    target.protocol = target.protocol === 'https:' ? 'wss:' : 'ws:';
    let cookie: string;
    try { cookie = await link.cookies(); } catch { socket.destroy(); return; }
    if (socket.destroyed) return;
    const upstream = new WebSocket(target, {
      headers: { Authorization: 'Bearer ' + link.token, Cookie: cookie },
      handshakeTimeout: 10_000, maxPayload: 16 * 1024 * 1024, followRedirects: false,
    });
    let local: WebSocket | undefined;
    const pipe = (to: WebSocket | undefined, data: RawData, binary: boolean) => {
      if (to?.readyState !== WebSocket.OPEN) return;
      if (to.bufferedAmount >= 8 * 1024 * 1024) { to.terminate(); return; }
      to.send(data, { binary }, (error) => { if (error) to.terminate(); });
    };
    socket.on('error', () => socket.destroy());
    socket.once('close', () => upstream.terminate());
    upstream.on('error', () => socket.destroy());
    upstream.once('close', () => socket.destroy());
    upstream.once('open', () => {
      if (socket.destroyed) { upstream.terminate(); return; }
      sockets.handleUpgrade(req, socket, head, (ws) => {
        local = ws;
        ws.on('error', () => ws.terminate());
        ws.on('message', (data, binary) => pipe(upstream, data, binary));
      });
    });
    upstream.on('message', (data, binary) => pipe(local, data, binary));
  }

  return { request, upgrade, close: () => { for (const ws of sockets.clients) ws.terminate(); sockets.close(); } };
}
