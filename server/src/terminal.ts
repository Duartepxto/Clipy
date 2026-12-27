// Um terminal a sério dentro do Clipy, na pasta do agente. Só neste computador: nem o telemóvel
// nem outro computador ligado lá chegam, e os agentes também não.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { WebSocket } from 'ws';
import { findAgent } from './store.ts';
import { which } from './util.ts';

interface Pty { onData(cb: (d: string) => void): void; onExit(cb: (e: { exitCode: number }) => void): void; write(d: string): void; resize(c: number, r: number): void; kill(): void }
interface Session { pty: Pty; buffer: string; viewers: Set<WebSocket> }
const sessions = new Map<string, Session>();
const KEEP = 200_000;

let lib: { spawn(file: string, args: string[], o: object): Pty } | null | undefined;
function pty() {
  if (lib === undefined) {
    const need = createRequire(import.meta.url);
    // na app instalada vem numa pasta ao lado do servidor (scripts/bundle-server.mjs)
    for (const from of ['@lydell/node-pty', join(import.meta.dirname, 'pty', 'lib', 'index.js')]) if (!lib) try { lib = need(from); } catch { /* tenta o seguinte */ }
    lib ??= null;
  }
  return lib;
}

function open(agentId: string, cols: number, rows: number): Session | null {
  const agent = findAgent(agentId);
  const p = pty();
  if (!agent || !p) return null;
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:CLIPY_|CLAUDE|ANTHROPIC_|ELECTRON_|AGENT_BROWSER_)/i.test(k)));
  const shell = process.platform === 'win32' ? (which('pwsh') || which('powershell') || 'powershell.exe') : process.env.SHELL || '/bin/bash';
  const s: Session = { pty: p.spawn(shell, process.platform === 'win32' ? ['-NoLogo'] : ['-l'], { name: 'xterm-256color', cols, rows, cwd: agent.cwd, env }), buffer: '', viewers: new Set() };
  const tell = (m: object) => { for (const v of s.viewers) if (v.readyState === 1) v.send(JSON.stringify(m)); };
  s.pty.onData((d) => { s.buffer = (s.buffer + d).slice(-KEEP); tell({ t: 'data', d }); });
  s.pty.onExit(({ exitCode }) => { if (sessions.get(agentId) === s) sessions.delete(agentId); tell({ t: 'exit', code: exitCode }); });
  sessions.set(agentId, s);
  return s;
}

const size = (n: unknown, min: number, max: number, fallback: number) => (Number.isInteger(n) ? Math.min(max, Math.max(min, n as number)) : fallback);

export function attachTerminal(agentId: string, ws: WebSocket) {
  let s: Session | null | undefined;
  ws.on('message', (raw) => {
    let m: { t?: string; d?: unknown; cols?: unknown; rows?: unknown };
    try { m = JSON.parse(String(raw)); } catch { return; }
    const cols = size(m.cols, 20, 400, 100), rows = size(m.rows, 5, 200, 30);
    if (m.t === 'open') {
      try { s = sessions.get(agentId) || open(agentId, cols, rows); } catch (e) { ws.send(JSON.stringify({ t: 'error', message: (e as Error).message })); return; }
      if (!s) { ws.send(JSON.stringify({ t: 'error', message: 'The terminal isn’t available in this installation.' })); return; }
      s.viewers.add(ws);
      try { s.pty.resize(cols, rows); } catch { /* a fechar */ }
      ws.send(JSON.stringify({ t: 'data', d: s.buffer, fresh: true }));
    } else if (!s) return;
    else if (m.t === 'in' && typeof m.d === 'string' && m.d.length <= 200_000) s.pty.write(m.d);
    else if (m.t === 'size') { try { s.pty.resize(cols, rows); } catch { /* a fechar */ } }
    else if (m.t === 'close') { try { s.pty.kill(); } catch { /* já saiu */ } }
  });
  ws.on('close', () => s?.viewers.delete(ws));
}

export function closeTerminals(agentId?: string) {
  for (const [k, s] of sessions) if (!agentId || k === agentId) { try { s.pty.kill(); } catch { /* já saiu */ } sessions.delete(k); }
}
