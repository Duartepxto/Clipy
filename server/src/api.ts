import { existsSync, mkdirSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, isAbsolute } from 'node:path';
import { homedir, platform } from 'node:os';
import type { Agent, Routine, Snapshot, Team } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { detectEngines } from './engines/index.ts';
import { listDir, readText, safeJoin, sendFile } from './files.ts';
import { rescheduled, runRoutine } from './routines.ts';
import { allLive, answer, resetAgent, send, stop } from './runtime.ts';
import { ensureCentral, newAgent, newTeam, seedStarter } from './seed.ts';
import { db, findAgent, findTeam, findThread, readItems, save } from './store.ts';
import { id, now } from './util.ts';

export const VERSION = '0.2.0';

export async function snapshot(): Promise<Snapshot> {
  return {
    profile: db.profile, teams: db.teams, agents: db.agents, threads: db.threads.filter((t) => !t.archived),
    artifacts: db.artifacts, proposals: db.proposals, routines: db.routines, live: allLive(),
    engines: await detectEngines(), host: { platform: platform(), home: homedir(), version: VERSION },
  };
}

class HttpError extends Error {
  status: number;
  constructor(status: number, msg: string) { super(msg); this.status = status; }
}

function body(req: IncomingMessage): Promise<any> {
  return new Promise((ok, fail) => {
    let s = '';
    req.setEncoding('utf8');
    req.on('data', (d) => { s += d; if (s.length > 2_000_000) req.destroy(); });
    req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { fail(new HttpError(400, 'JSON inválido')); } });
    req.on('error', fail);
  });
}

function json(res: ServerResponse, data: unknown, status = 200): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
}

const pick = <T extends object>(src: any, keys: (keyof T)[]): Partial<T> =>
  Object.fromEntries(keys.filter((k) => src[k] !== undefined).map((k) => [k, src[k]])) as Partial<T>;

const AGENT_KEYS: (keyof Agent)[] = ['name', 'role', 'tagline', 'shape', 'color', 'teamId', 'engine', 'model', 'effort', 'cwd', 'instructions', 'approvals', 'voice', 'memory', 'pos'];
const RESET_KEYS = new Set(['engine', 'model', 'effort', 'cwd', 'approvals', 'instructions', 'name', 'role', 'tagline', 'teamId']);

function needAgent(idv: string) { const a = findAgent(idv); if (!a) throw new HttpError(404, 'agente não encontrado'); return a; }

type Handler = (req: IncomingMessage, res: ServerResponse, p: string[], url: URL) => Promise<void> | void;
const routes: [string, RegExp, Handler][] = [];
const on = (method: string, path: string, h: Handler) =>
  routes.push([method, new RegExp('^' + path.replace(/:\w+/g, '([^/]+)').replace(/\*$/, '(.*)') + '$'), h]);

on('GET', '/api/snapshot', async (_q, res) => json(res, await snapshot()));
on('POST', '/api/engines/refresh', async (_q, res) => {
  const engines = await detectEngines(true);
  bus.emit({ type: 'engines', engines });
  json(res, engines);
});

on('POST', '/api/onboard', async (req, res) => {
  const b = await body(req);
  db.profile.name = String(b.name || '').slice(0, 40);
  const engine = b.engine === 'opencode' ? 'opencode' : 'claude';
  ensureCentral(engine);
  const central = db.agents.find((a) => a.central)!;
  central.engine = engine;
  if (b.template === 'starter' && db.agents.length <= 1) seedStarter(engine);
  db.profile.onboarded = true;
  save(true);
  bus.emit({ type: 'profile', profile: db.profile });
  bus.emit({ type: 'snapshot', data: await snapshot() });
  json(res, { ok: true });
});
on('PATCH', '/api/profile', async (req, res) => {
  const b = await body(req);
  if (typeof b.name === 'string') db.profile.name = b.name.slice(0, 40);
  save();
  bus.emit({ type: 'profile', profile: db.profile });
  json(res, db.profile);
});

// ── Agentes ──
on('POST', '/api/agents', async (req, res) => {
  const b = await body(req);
  if (!b.name) throw new HttpError(400, 'falta o nome');
  const a = newAgent(pick<Agent>(b, AGENT_KEYS) as Agent);
  save();
  json(res, a);
});
on('PATCH', '/api/agents/:id', async (req, res, [aid]) => {
  const a = needAgent(aid);
  const b = await body(req);
  const patch = pick<Agent>(b, AGENT_KEYS);
  if (patch.cwd) {
    if (!isAbsolute(patch.cwd)) throw new HttpError(400, 'a pasta tem de ser um caminho absoluto');
    mkdirSync(patch.cwd, { recursive: true });
  }
  Object.assign(a, patch);
  if (Object.keys(patch).some((k) => RESET_KEYS.has(k))) resetAgent(a.id);
  save();
  bus.emit({ type: 'agent', agent: a });
  json(res, a);
});
on('DELETE', '/api/agents/:id', async (_q, res, [aid]) => {
  const a = needAgent(aid);
  if (a.central) throw new HttpError(400, 'o Clipy não pode ser apagado');
  resetAgent(a.id);
  db.agents = db.agents.filter((x) => x.id !== a.id);
  for (const t of db.teams) if (t.chiefId === a.id) { t.chiefId = null; bus.emit({ type: 'team', team: t }); }
  db.routines = db.routines.filter((r) => r.agentId !== a.id);
  save();
  bus.emit({ type: 'agent:removed', id: a.id });
  json(res, { ok: true });
});
on('GET', '/api/agents/:id/files', (_q, res, [aid], url) => {
  const a = needAgent(aid);
  const list = listDir(a.cwd, url.searchParams.get('path') || '');
  if (!list) throw new HttpError(404, 'pasta não encontrada');
  json(res, { root: a.cwd, entries: list });
});
on('GET', '/api/agents/:id/file', (_q, res, [aid], url) => {
  const a = needAgent(aid);
  const f = readText(a.cwd, url.searchParams.get('path') || '');
  if (!f) throw new HttpError(404, 'ficheiro não encontrado');
  json(res, f);
});
on('GET', '/api/agents/:id/raw/*', (_q, res, [aid, rel]) => {
  const a = needAgent(aid);
  const f = safeJoin(a.cwd, decodeURIComponent(rel));
  if (!f) throw new HttpError(403, 'fora da pasta do agente');
  sendFile(res, f);
});

// ── Equipas ──
on('POST', '/api/teams', async (req, res) => {
  const b = await body(req);
  const t = newTeam(String(b.name || 'Equipa').slice(0, 24), b.color || '#7db4ff');
  save();
  json(res, t);
});
on('PATCH', '/api/teams/:id', async (req, res, [tid]) => {
  const t = findTeam(tid);
  if (!t) throw new HttpError(404, 'equipa não encontrada');
  Object.assign(t, pick<Team>(await body(req), ['name', 'color', 'chiefId']));
  save();
  bus.emit({ type: 'team', team: t });
  json(res, t);
});
on('DELETE', '/api/teams/:id', async (_q, res, [tid]) => {
  db.teams = db.teams.filter((t) => t.id !== tid);
  for (const a of db.agents) if (a.teamId === tid) { a.teamId = null; bus.emit({ type: 'agent', agent: a }); }
  save();
  bus.emit({ type: 'team:removed', id: tid });
  json(res, { ok: true });
});

// ── Conversas ──
on('POST', '/api/send', async (req, res) => {
  const b = await body(req);
  needAgent(b.agentId);
  const text = String(b.text || '').trim();
  if (!text) throw new HttpError(400, 'mensagem vazia');
  const files = Array.isArray(b.files) ? b.files.filter((f: unknown) => typeof f === 'string' && isAbsolute(f as string) && existsSync(f as string)) : [];
  const t = send(b.agentId, text, { threadId: b.threadId || null, files });
  json(res, { threadId: t.id });
});
on('GET', '/api/threads/:id/items', (_q, res, [tid]) => json(res, readItems(tid)));
on('PATCH', '/api/threads/:id', async (req, res, [tid]) => {
  const t = findThread(tid);
  if (!t) throw new HttpError(404, 'conversa não encontrada');
  const b = await body(req);
  if (typeof b.title === 'string') t.title = b.title.slice(0, 80);
  if (typeof b.archived === 'boolean') t.archived = b.archived;
  save();
  bus.emit({ type: 'thread', thread: t });
  json(res, t);
});
on('POST', '/api/threads/:id/stop', (_q, res, [tid]) => { stop(tid); json(res, { ok: true }); });
on('POST', '/api/threads/:id/approve', async (req, res, [tid]) => {
  const b = await body(req);
  answer(tid, b.itemId, b.decision === 'deny' ? 'deny' : b.decision === 'always' ? 'always' : 'allow');
  json(res, { ok: true });
});

// ── Propostas do Clipy ──
on('POST', '/api/proposals/:id', async (req, res, [pid]) => {
  const p = db.proposals.find((x) => x.id === pid);
  if (!p || p.status !== 'pending') throw new HttpError(404, 'proposta não encontrada');
  const b = await body(req);
  if (b.accept) {
    const teamByName = new Map(db.teams.map((t) => [t.name.toLowerCase(), t]));
    for (const t of p.teams) if (!teamByName.has(t.name.toLowerCase())) teamByName.set(t.name.toLowerCase(), newTeam(t.name, t.color));
    const central = db.agents.find((a) => a.central);
    for (const pa of p.agents) {
      const team = pa.team ? teamByName.get(pa.team.toLowerCase()) || (() => { const t = newTeam(pa.team!, pa.color); teamByName.set(pa.team!.toLowerCase(), t); return t; })() : null;
      const a = newAgent({ ...pa, tagline: pa.tagline || '', teamId: team?.id ?? null, engine: pa.engine || central?.engine }, central?.engine);
      if (team && !team.chiefId) { team.chiefId = a.id; bus.emit({ type: 'team', team }); }
    }
  }
  p.status = b.accept ? 'accepted' : 'declined';
  save();
  bus.emit({ type: 'proposal', proposal: p });
  if (b.accept) send(p.agentId, 'Aprovei a tua proposta: a equipa já está no mapa.', { threadId: p.threadId });
  json(res, p);
});

// ── Artefactos ──
on('GET', '/api/artifacts/:id/raw/*', (_q, res, [aid, rel]) => {
  const art = db.artifacts.find((x) => x.id === aid);
  if (!art?.path) throw new HttpError(404, 'artefacto não encontrado');
  // ficheiros relativos (css, imagens de uma página) servem-se da mesma pasta
  const want = decodeURIComponent(rel);
  const base = art.path.split(/[\\/]/).pop();
  const f = !want || want === base ? art.path : safeJoin(dirname(art.path), want);
  if (!f) throw new HttpError(403, 'fora da pasta do artefacto');
  sendFile(res, f);
});

// ── Rotinas ──
on('POST', '/api/routines', async (req, res) => {
  const b = await body(req);
  needAgent(b.agentId);
  const r: Routine = {
    id: id('r_'), agentId: b.agentId, title: String(b.title || 'Rotina').slice(0, 60), prompt: String(b.prompt || ''),
    schedule: b.schedule?.kind === 'interval' ? { kind: 'interval', minutes: Math.max(5, Number(b.schedule.minutes) || 60) } : { kind: 'daily', time: /^\d\d:\d\d$/.test(b.schedule?.time) ? b.schedule.time : '09:00', days: b.schedule?.days },
    enabled: b.enabled !== false, lastRunAt: null, createdAt: now(),
  };
  db.routines.push(r);
  save();
  bus.emit({ type: 'routine', routine: r });
  json(res, r);
});
on('PATCH', '/api/routines/:id', async (req, res, [rid]) => {
  const r = db.routines.find((x) => x.id === rid);
  if (!r) throw new HttpError(404, 'rotina não encontrada');
  Object.assign(r, pick<Routine>(await body(req), ['title', 'prompt', 'schedule', 'enabled']));
  rescheduled(r.id);
  save();
  bus.emit({ type: 'routine', routine: r });
  json(res, r);
});
on('DELETE', '/api/routines/:id', (_q, res, [rid]) => {
  db.routines = db.routines.filter((r) => r.id !== rid);
  save();
  bus.emit({ type: 'routine:removed', id: rid });
  json(res, { ok: true });
});
on('POST', '/api/routines/:id/run', (_q, res, [rid]) => {
  const r = db.routines.find((x) => x.id === rid);
  if (!r) throw new HttpError(404, 'rotina não encontrada');
  runRoutine(r);
  json(res, { ok: true });
});

on('GET', '/api/fs/exists', (_q, res, _p, url) => {
  const p = url.searchParams.get('path') || '';
  json(res, { exists: isAbsolute(p) && existsSync(p) && statSync(p).isDirectory() });
});

export async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  for (const [method, re, h] of routes) {
    if (req.method !== method) continue;
    const m = url.pathname.match(re);
    if (!m) continue;
    // proteção CSRF: pedidos que alteram estado precisam do cabeçalho próprio
    if (method !== 'GET' && req.headers['x-clipy'] !== '1') { json(res, { error: 'pedido recusado' }, 403); return true; }
    try { await h(req, res, m.slice(1), url); }
    catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (!res.headersSent) json(res, { error: (e as Error).message }, status);
    }
    return true;
  }
  return false;
}

