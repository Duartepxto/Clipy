// Servidores de projeto: o Clipy liga-os, guarda o que escrevem e sabe em que endereço ficaram.
// Assim continuam ligados entre turnos, não se abrem duas vezes, e tu vês e páras cada um.
import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { connect } from 'node:net';
import { isAbsolute, resolve } from 'node:path';
import type { ProjectServer } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { db, save } from './store.ts';
import { HttpError, id, now } from './util.ts';

const LOG_LINES = 1500, MAX_RUNNING = 12, READY_MS = 25_000;
interface Running { proc: ChildProcess; log: string[]; partial: string; asked: boolean; ready: Promise<void> }
const running = new Map<string, Running>();
const logs = new Map<string, string[]>(); // o último registo fica para ler depois de parar

const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07]*(?:\x07|\x1b\\)/g;
const LOCAL_URL = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):\d{2,5}[^\s"'<>)\]]*/i;

function changed(s: ProjectServer) { save(); bus.emit({ type: 'server', server: { ...s } }); }
export const findServer = (sid: string) => db.servers.find((s) => s.id === sid);
export const serverLog = (sid: string, lines = 200) => (logs.get(sid) || []).slice(-lines).join('\n');

const answers = (port: number) => new Promise<boolean>((ok) => {
  const s = connect({ port, host: 'localhost' });
  const end = (v: boolean) => { s.destroy(); ok(v); };
  s.setTimeout(600, () => end(false)); s.once('connect', () => end(true)); s.once('error', () => end(false));
});

/** O ambiente do servidor: o teu, sem nada que seja do Clipy ou das contas de IA. */
function serverEnv(port?: number) {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(?:CLIPY_|CLAUDE|ANTHROPIC_|ELECTRON_|AGENT_BROWSER_)/i.test(k)) env[k] = v;
  return { ...env, BROWSER: 'none', NO_COLOR: '1', FORCE_COLOR: '0', ...(port ? { PORT: String(port) } : {}) };
}

function killTree(proc: ChildProcess) {
  if (!proc.pid || proc.exitCode !== null) return;
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(proc.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true, timeout: 8000 });
    else process.kill(-proc.pid, 'SIGTERM');
  } catch { try { proc.kill(); } catch { /* já saiu */ } }
}

export function defineServer(b: { name?: unknown; command?: unknown; cwd: string; port?: unknown; agentId?: string }): ProjectServer {
  const command = String(b.command || '').trim();
  if (!command || command.length > 500 || /[\r\n]/.test(command)) throw new HttpError(400, 'Give one command line, such as “pnpm dev”.');
  if (!isAbsolute(b.cwd) || !existsSync(b.cwd) || !statSync(b.cwd).isDirectory()) throw new HttpError(400, 'That folder doesn’t exist.');
  const cwd = resolve(b.cwd);
  const name = String(b.name || command.split(/\s+/).slice(0, 3).join(' ')).trim().slice(0, 40);
  const port = Number(b.port);
  const valid = Number.isInteger(port) && port > 0 && port < 65536 ? port : undefined;
  let s = db.servers.find((x) => x.cwd === cwd && (x.name.toLowerCase() === name.toLowerCase() || x.command === command));
  if (s) {
    if (running.has(s.id) && s.command !== command) throw new HttpError(409, `“${s.name}” is running with another command (${s.command}). Stop it first.`);
    Object.assign(s, { command, name, port: valid ?? s.port });
  } else {
    s = { id: id('sv_'), name, command, cwd, port: valid, agentId: b.agentId, status: 'stopped', createdAt: now() };
    db.servers.push(s);
  }
  changed(s);
  return s;
}

export async function startServerProcess(s: ProjectServer): Promise<ProjectServer> {
  const already = running.get(s.id);
  if (already) { await already.ready; return s; }
  if (running.size >= MAX_RUNNING) throw new HttpError(409, `${MAX_RUNNING} project servers are already running. Stop one first.`);
  if (s.port && await answers(s.port)) throw new HttpError(409, `Port ${s.port} is already in use by another program. Use another port, or stop what is there.`);
  if (running.has(s.id)) return s;
  const proc = spawn(s.command, { shell: true, cwd: s.cwd, env: serverEnv(s.port), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' });
  const log: string[] = [];
  logs.set(s.id, log);
  let settle = () => {};
  const run: Running = { proc, log, partial: '', asked: false, ready: new Promise<void>((ok) => { settle = ok; }) };
  running.set(s.id, run);
  Object.assign(s, { status: 'starting', startedAt: now(), url: undefined, exitCode: undefined });
  changed(s);
  const up = (url?: string) => {
    if (running.get(s.id) !== run || s.status !== 'starting') return;
    s.status = 'running';
    if (url) s.url = url;
    clearInterval(probe); clearTimeout(limit); changed(s); settle();
  };
  const read = (d: Buffer | string) => {
    const parts = (run.partial + String(d).replace(ANSI, '').replace(/\r(?!\n)/g, '\n')).split(/\r?\n/);
    run.partial = (parts.pop() || '').slice(-4000);
    for (const line of parts) {
      log.push(line.slice(0, 2000));
      if (!s.url) {
        const url = LOCAL_URL.exec(line)?.[0].replace(/0\.0\.0\.0|\[::1?\]/, 'localhost').replace(/[.,;]$/, '');
        if (url) { if (s.status === 'starting') up(url); else { s.url = url; changed(s); } }
      }
    }
    if (log.length > LOG_LINES) log.splice(0, log.length - LOG_LINES);
  };
  proc.stdout?.on('data', read); proc.stderr?.on('data', read);
  const probe = setInterval(() => { if (s.port) void answers(s.port).then((ok) => { if (ok) up(`http://localhost:${s.port}`); }); }, 400);
  const limit = setTimeout(() => up(), READY_MS);
  let ended = false;
  const end = (code: number | null, why?: string) => {
    if (ended) return;
    ended = true;
    clearInterval(probe); clearTimeout(limit);
    if (run.partial) log.push(run.partial);
    if (why) log.push(why);
    if (running.get(s.id) === run) running.delete(s.id);
    Object.assign(s, { status: run.asked || code === 0 ? 'stopped' : 'failed', exitCode: code ?? undefined, url: undefined });
    if (db.servers.includes(s)) changed(s);
    settle();
  };
  proc.on('error', (e) => end(null, e.message));
  proc.on('exit', (code) => end(code));
  await run.ready;
  return s;
}

export async function stopServer(s: ProjectServer): Promise<void> {
  const run = running.get(s.id);
  if (!run) return;
  run.asked = true;
  const gone = new Promise<void>((ok) => { run.proc.once('exit', () => ok()); });
  // sem bloquear: com o computador carregado o taskkill demora segundos e o Clipy parava com ele
  if (process.platform === 'win32' && run.proc.pid && run.proc.exitCode === null) await new Promise<void>((ok) => { execFile('taskkill', ['/pid', String(run.proc.pid), '/t', '/f'], { windowsHide: true, timeout: 15_000 }, (e) => { if (e) run.proc.kill(); ok(); }); });
  else killTree(run.proc);
  await Promise.race([gone, new Promise<void>((ok) => { setTimeout(ok, 5000).unref(); })]);
}

export async function removeServer(s: ProjectServer): Promise<void> {
  await stopServer(s);
  db.servers = db.servers.filter((x) => x !== s);
  logs.delete(s.id);
  save();
  bus.emit({ type: 'server:removed', id: s.id });
}

/** Ao fechar o Clipy nada fica pendurado; ao abrir, tudo aparece parado. */
export function stopAllServers() { for (const run of running.values()) { run.asked = true; killTree(run.proc); } running.clear(); }
export function resetServers() { for (const s of db.servers) Object.assign(s, { status: 'stopped', url: undefined, exitCode: undefined }); }

export function describeServer(s: ProjectServer): string {
  return `${s.name} (${s.id}) — ${s.status}${s.url ? ` at ${s.url}` : ''}${s.status === 'failed' ? ` (exit code ${s.exitCode ?? '?'})` : ''} · ${s.command} · ${s.cwd}`;
}
