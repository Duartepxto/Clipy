import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, isAbsolute, join } from 'node:path';
import { homedir, platform } from 'node:os';
import { execFile } from 'node:child_process';
import type { Agent, Channel, Item, Routine, Settings, Snapshot, Team } from '../../shared/types.ts';
import { createChannel, postToChannel, removeChannel } from './channels.ts';
import { bus } from './bus.ts';
import { detectEngines } from './engines/index.ts';
import { isSecretName, listDir, readText, safeJoin, sendFile } from './files.ts';
import * as android from './android.ts';
import { createPairing, phoneAccess, phoneDir, startPhone, stopPhone } from './phone.ts';
import { removeDevice } from './devices.ts';
import { rescheduled, runRoutine } from './routines.ts';
import { allLive, answer, answerQuestion, deleteThread, pendingItems, resetAgent, send, stop } from './runtime.ts';
import { ensureCentral, newAgent, newTeam, seedStarter } from './seed.ts';
import { db, DEFAULT_SETTINGS, findAgent, findTeam, findThread, HOME, logActivity, readActivity, readItems, readKeys, save, writeKeys } from './store.ts';
import { HttpError, id, now, writeAtomic } from './util.ts';
import { transcribe } from './voice.ts';
import QRCode from 'qrcode';
import { ANDROID_PAGE } from '../../shared/links.ts';

export const VERSION = '0.5.7';

const KEY_NAMES = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY', 'GROQ_API_KEY'];
export function publicSettings(): Settings {
  const k = readKeys();
  return { ...db.settings, keys: Object.fromEntries(KEY_NAMES.map((n) => [n, !!k[n]])) };
}

export async function snapshot(): Promise<Snapshot> {
  return {
    profile: db.profile, teams: db.teams, agents: db.agents, threads: db.threads.filter((t) => !t.archived),
    artifacts: db.artifacts, proposals: db.proposals, routines: db.routines, channels: db.channels, settings: publicSettings(), live: allLive(),
    engines: await detectEngines(), host: { platform: platform(), home: homedir(), version: VERSION },
  };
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

const AGENT_KEYS: (keyof Agent)[] = ['askPeers', 'alwaysAllow', 'name', 'role', 'tagline', 'shape', 'color', 'teamId', 'engine', 'model', 'effort', 'cwd', 'instructions', 'approvals', 'voice', 'speak', 'web', 'mcpServers', 'memory', 'pos'];
const RESET_KEYS = new Set(['engine', 'model', 'effort', 'cwd', 'approvals', 'instructions', 'name', 'role', 'tagline', 'teamId', 'web', 'mcpServers']);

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

// ── Definições ──
on('PATCH', '/api/settings', async (req, res) => {
  const b = await body(req);
  const changed: string[] = [];
  for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof typeof DEFAULT_SETTINGS)[]) {
    if (k === 'phoneAccess' || b[k] === undefined || typeof b[k] !== typeof DEFAULT_SETTINGS[k]) continue;
    (db.settings as Record<string, unknown>)[k] = b[k];
    changed.push(k);
  }
  db.settings.parallelThreads = Math.max(1, Math.min(12, Math.round(db.settings.parallelThreads)));
  db.settings.fontSize = Math.max(12, Math.min(18, Math.round(db.settings.fontSize)));
  save();
  if (changed.length) logActivity({ kind: 'settings', text: `Definições alteradas: ${changed.join(', ')}` });
  bus.emit({ type: 'settings', settings: publicSettings() });
  json(res, publicSettings());
});
on('PUT', '/api/settings/keys', async (req, res) => {
  const b = await body(req);
  if (!KEY_NAMES.includes(b.name)) throw new HttpError(400, 'chave desconhecida');
  const k = readKeys();
  if (b.value) k[b.name] = String(b.value).trim(); else delete k[b.name];
  writeKeys(k);
  logActivity({ kind: 'settings', text: `${b.value ? 'Guardou' : 'Apagou'} a chave ${b.name}` });
  bus.emit({ type: 'settings', settings: publicSettings() });
  json(res, publicSettings());
});
on('GET', '/api/activity', (_q, res) => json(res, readActivity()));
on('GET', '/api/usage', (_q, res) => {
  const from = Date.now() - 7 * 86_400_000;
  const per: Record<string, { turns: number; tokens: number; costUsd: number }> = {};
  for (const t of db.threads.filter((x) => x.updatedAt >= from)) {
    for (const it of readItems(t.id)) {
      if (it.kind !== 'turn' || it.ts < from) continue;
      const p = (per[t.agentId] ||= { turns: 0, tokens: 0, costUsd: 0 });
      p.turns++; p.tokens += it.tokens || 0; p.costUsd += it.costUsd || 0;
    }
  }
  json(res, per);
});
on('POST', '/api/backup', (_q, res) => {
  const dir = join(homedir(), 'Downloads');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `clipy-backup-${new Date().toISOString().slice(0, 10)}.json`);
  const threads = Object.fromEntries(db.threads.map((t) => [t.id, readItems(t.id)]));
  writeAtomic(file, JSON.stringify({ version: VERSION, at: Date.now(), state: db, threads }, null, 1));
  logActivity({ kind: 'backup', text: `Cópia de segurança em ${file}` });
  json(res, { file });
});
on('GET', '/api/data-dir', (_q, res) => json(res, { home: HOME }));
on('GET', '/api/skills', (_q, res) => {
  const out: { name: string; description: string; path: string }[] = [];
  const d = join(homedir(), '.claude', 'skills');
  if (existsSync(d)) {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const f = join(d, e.name, 'SKILL.md');
      if (!e.isDirectory() || !existsSync(f)) continue;
      const fm = /^---\s*\n([\s\S]*?)\n---/.exec(readFileSync(f, 'utf8').slice(0, 4000))?.[1] || '';
      out.push({ name: /^name:\s*(.+)$/m.exec(fm)?.[1]?.trim() || e.name, description: /^description:\s*(.+)$/m.exec(fm)?.[1]?.trim() || '', path: f });
    }
  }
  json(res, out);
});

// ── Canais ──
on('POST', '/api/channels', async (req, res) => {
  const b = await body(req);
  const members: string[] = Array.isArray(b.memberIds) ? b.memberIds.filter((m: unknown): m is string => typeof m === 'string') : [];
  if (members.length < 2) throw new HttpError(400, 'um canal precisa de pelo menos dois agentes');
  const rule = ['lead', 'everyone', 'mentions'].includes(b.rule) ? b.rule : 'lead';
  const ch = createChannel(String(b.name || 'canal'), members, rule, b.leadId || null);
  logActivity({ kind: 'channel', text: `Criou o canal #${ch.name}` });
  json(res, ch);
});
on('PATCH', '/api/channels/:id', async (req, res, [cid]) => {
  const ch = db.channels.find((c) => c.id === cid);
  if (!ch) throw new HttpError(404, 'canal não encontrado');
  Object.assign(ch, pick<Channel>(await body(req), ['name', 'memberIds', 'rule', 'leadId']));
  save();
  bus.emit({ type: 'channel', channel: ch });
  json(res, ch);
});
on('DELETE', '/api/channels/:id', (_q, res, [cid]) => { removeChannel(cid); json(res, { ok: true }); });
on('GET', '/api/channels/:id/items', (_q, res, [cid]) => {
  const ch = db.channels.find((c) => c.id === cid);
  json(res, ch ? readItems(ch.threadId) : []);
});
on('POST', '/api/channels/:id/post', async (req, res, [cid]) => {
  const ch = db.channels.find((c) => c.id === cid);
  if (!ch) throw new HttpError(404, 'canal não encontrado');
  const text = String((await body(req)).text || '').trim();
  if (!text) throw new HttpError(400, 'mensagem vazia');
  postToChannel(ch, text);
  json(res, { ok: true });
});

// ── Agentes ──
on('POST', '/api/agents', async (req, res) => {
  const b = await body(req);
  if (!b.name) throw new HttpError(400, 'falta o nome');
  const a = newAgent({ engine: db.settings.defaultEngine, effort: db.settings.defaultEffort, ...pick<Agent>(b, AGENT_KEYS) } as Agent);
  logActivity({ kind: 'agent', text: `Criou ${a.name}`, agentId: a.id });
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
  applyAgentPatch(a, patch, 'Alterou');
  json(res, a);
});

/** Aplica alterações a um agente e regista-as no histórico (com os valores antigos, para desfazer). */
function applyAgentPatch(a: Agent, patch: Partial<Agent>, verb: string) {
  const prev: Record<string, unknown> = {}, next: Record<string, unknown> = {};
  for (const k of Object.keys(patch) as (keyof Agent)[]) {
    if (JSON.stringify(a[k]) !== JSON.stringify(patch[k])) { prev[k] = a[k] ?? null; next[k] = patch[k] ?? null; }
  }
  Object.assign(a, patch);
  if (Object.keys(patch).some((k) => RESET_KEYS.has(k))) resetAgent(a.id);
  save();
  bus.emit({ type: 'agent', agent: a });
  const keys = Object.keys(prev).filter((k) => k !== 'pos');
  if (keys.length) logActivity({ kind: 'agent-edit', agentId: a.id, text: `${verb}: ${keys.join(', ')}`, prev, next });
}
on('GET', '/api/agents/:id/history', (_q, res, [aid]) => {
  needAgent(aid);
  json(res, readActivity(1500).filter((e) => e.kind === 'agent-edit' && e.agentId === aid).slice(0, 80));
});
on('POST', '/api/agents/:id/undo', async (req, res, [aid]) => {
  const a = needAgent(aid);
  const b = await body(req);
  const entry = readActivity(1500).find((e) => e.id === b.entryId && e.agentId === aid && e.prev);
  if (!entry?.prev) throw new HttpError(404, 'alteração não encontrada');
  applyAgentPatch(a, entry.prev as Partial<Agent>, 'Desfez');
  json(res, a);
});
on('POST', '/api/agents/:id/screen', (_q, res, [aid]) => {
  const a = needAgent(aid);
  const art = { id: id('a_'), agentId: a.id, threadId: '', title: `Ecrã de ${a.name}`, kind: 'screen' as const, createdAt: now() };
  db.artifacts.push(art);
  save();
  bus.emit({ type: 'artifact', artifact: art });
  json(res, art);
});
on('DELETE', '/api/agents/:id', async (_q, res, [aid]) => {
  const a = needAgent(aid);
  if (a.central) throw new HttpError(400, 'o Clipy não pode ser apagado');
  resetAgent(a.id);
  db.agents = db.agents.filter((x) => x.id !== a.id);
  logActivity({ kind: 'agent', text: `Apagou ${a.name}` });
  for (const c of db.channels) c.memberIds = c.memberIds.filter((m) => m !== a.id);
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
on('PUT', '/api/agents/:id/file', async (req, res, [aid]) => {
  const a = needAgent(aid);
  const b = await body(req);
  const rel = String(b.path || '');
  const f = rel ? safeJoin(a.cwd, rel) : null;
  if (!f) throw new HttpError(403, 'fora da pasta do agente');
  if (isSecretName(f)) throw new HttpError(403, 'ficheiro de credenciais');
  mkdirSync(dirname(f), { recursive: true });
  writeAtomic(f, String(b.text ?? '').slice(0, 2_000_000));
  logActivity({ kind: 'agent', text: `Editaste ${rel} (${a.name})` });
  json(res, { ok: true });
});

// ── Ditado e chamadas na nuvem: só se houver uma chave OpenAI; o áudio não fica guardado ──
on('POST', '/api/transcribe', async (req, res) => json(res, await transcribe(await body(req))));

// ── Telemóvel: emuladores e telemóveis Android ligados por adb ──
const serialOf = (b: { serial?: unknown }) => String(b.serial || '');
const apkPath = () => (phoneDir() ? join(phoneDir()!, 'clipy.apk') : '');
on('GET', '/api/phone', async (_q, res) => json(res, { ...(await android.status()), clipyApk: !!apkPath() && existsSync(apkPath()) }));
on('POST', '/api/phone/accel', async (_q, res) => json(res, await android.checkAccel()));
on('GET', '/api/phone/screen', async (_q, res, _p, url) => {
  const serial = url.searchParams.get('serial') || (await android.firstDevice()) || '';
  try { const png = await android.screen(serial); res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'Content-Length': png.length }).end(png); }
  catch { throw new HttpError(404, 'sem telemóvel ligado'); }
});
on('POST', '/api/phone/start', async (req, res) => {
  const b = await body(req);
  try { await android.startAvd(String(b.avd || '')); } catch (e) { throw new HttpError(400, (e as Error).message); }
  json(res, await android.status(true));
});
on('POST', '/api/phone/stop', async (req, res) => {
  await android.stopEmulator(serialOf(await body(req)));
  json(res, await android.status(true));
});
on('POST', '/api/phone/input', async (req, res) => {
  const b = await body(req);
  try { await android.input(serialOf(b), b as android.PhoneInput); } catch (e) { throw new HttpError(400, (e as Error).message); }
  json(res, { ok: true });
});
on('POST', '/api/phone/install', async (req, res) => {
  try { await android.installApk(serialOf(await body(req)), apkPath()); } catch (e) { throw new HttpError(400, (e as Error).message); }
  json(res, { ok: true });
});
// instala (se faltar), liga o acesso do telemóvel, emparelha e abre o Clipy no aparelho
on('POST', '/api/phone/connect', async (req, res) => {
  const serial = serialOf(await body(req));
  try {
    if (!phoneAccess().enabled) { await startPhone(); db.settings.phoneAccess = true; save(); bus.emit({ type: 'settings', settings: publicSettings() }); }
    const pair = await createPairing();
    const url = await android.openClipy(serial, pair.code, phoneAccess().port);
    json(res, { ok: true, url });
  } catch (e) { throw new HttpError(400, (e as Error).message); }
});
on('POST', '/api/phone/create', (_q, res) => json(res, android.createEmulator()));

on('GET', '/api/agents/:id/raw/*', (_q, res, [aid, rel]) => {
  const a = needAgent(aid);
  const f = safeJoin(a.cwd, decodeURIComponent(rel));
  if (!f) throw new HttpError(403, 'fora da pasta do agente');
  sendFile(res, f);
});

// ── Memória: o ficheiro que a engine lê sempre (CLAUDE.md / AGENTS.md) ──
const memoryFile = (a: Agent) => join(a.cwd, a.engine === 'opencode' ? 'AGENTS.md' : 'CLAUDE.md');
on('GET', '/api/agents/:id/memory', (_q, res, [aid]) => {
  const a = needAgent(aid);
  const f = memoryFile(a);
  json(res, { file: f, text: existsSync(f) ? readFileSync(f, 'utf8') : '' });
});
on('PUT', '/api/agents/:id/memory', async (req, res, [aid]) => {
  const a = needAgent(aid);
  const b = await body(req);
  writeAtomic(memoryFile(a), String(b.text ?? '').slice(0, 200_000));
  json(res, { ok: true });
});

// ── Skills que a engine encontra ──
on('GET', '/api/agents/:id/skills', (_q, res, [aid]) => {
  const a = needAgent(aid);
  const dirs = a.engine === 'opencode'
    ? [join(homedir(), '.config', 'opencode', 'skills'), join(a.cwd, '.opencode', 'skills'), join(homedir(), '.claude', 'skills'), join(a.cwd, '.claude', 'skills')]
    : [join(homedir(), '.claude', 'skills'), join(a.cwd, '.claude', 'skills')];
  const out: { name: string; description: string; where: string; path: string }[] = [];
  for (const d of dirs) {
    if (!existsSync(d)) continue;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const f = join(d, e.name, 'SKILL.md');
      if (!e.isDirectory() || !existsSync(f)) continue;
      const head = readFileSync(f, 'utf8').slice(0, 4000);
      const fm = /^---\s*\n([\s\S]*?)\n---/.exec(head)?.[1] || '';
      const field = (k: string) => new RegExp(`^${k}:\\s*(.+)$`, 'm').exec(fm)?.[1]?.replace(/^["']|["']$/g, '').trim();
      out.push({ name: field('name') || e.name, description: field('description') || '', where: d.startsWith(a.cwd) ? 'pasta do agente' : 'conta', path: f });
    }
  }
  json(res, out);
});

// ── Uso e atividade (lidos das transcrições) ──
function agentItems(aid: string, sinceMs: number) {
  const out: { threadId: string; item: Item }[] = [];
  for (const t of db.threads.filter((x) => x.agentId === aid && x.updatedAt >= sinceMs)) {
    for (const it of readItems(t.id)) if (it.ts >= sinceMs) out.push({ threadId: t.id, item: it });
  }
  return out.sort((a, b) => a.item.ts - b.item.ts);
}
on('GET', '/api/agents/:id/usage', (_q, res, [aid]) => {
  needAgent(aid);
  const DAY = 86_400_000;
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const from = start.getTime() - 6 * DAY;
  const days = Array.from({ length: 7 }, (_, i) => ({ day: from + i * DAY, turns: 0, tokens: 0, costUsd: 0, ms: 0 }));
  let tools = 0;
  for (const { item } of agentItems(aid, from)) {
    const d = days[Math.min(6, Math.floor((item.ts - from) / DAY))];
    if (item.kind === 'turn') { d.turns++; d.tokens += item.tokens || 0; d.costUsd += item.costUsd || 0; d.ms += item.durationMs; }
    if (item.kind === 'tool') tools++;
  }
  json(res, { days, tools });
});
on('GET', '/api/agents/:id/activity', (_q, res, [aid]) => {
  needAgent(aid);
  const items = agentItems(aid, Date.now() - 14 * 86_400_000)
    .filter(({ item }) => ['tool', 'approval', 'artifact', 'turn', 'handoff', 'notice', 'user'].includes(item.kind))
    .slice(-300);
  json(res, items);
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
  const t = send(b.agentId, text, { threadId: b.threadId || null, files, voice: b.voice === true });
  json(res, { threadId: t.id });
});
on('GET', '/api/threads/:id/items', (_q, res, [tid]) => json(res, readItems(tid)));
on('PATCH', '/api/threads/:id', async (req, res, [tid]) => {
  const t = findThread(tid);
  if (!t) throw new HttpError(404, 'conversa não encontrada');
  const b = await body(req);
  if (typeof b.title === 'string') t.title = b.title.slice(0, 80);
  if (typeof b.archived === 'boolean') t.archived = b.archived;
  if (typeof b.pinned === 'boolean') t.pinned = b.pinned;
  save();
  bus.emit({ type: 'thread', thread: t });
  json(res, t);
});
on('DELETE', '/api/threads/:id', (_q, res, [tid]) => {
  const t = findThread(tid);
  if (!t) throw new HttpError(404, 'conversa não encontrada');
  if (!deleteThread(tid)) throw new HttpError(409, 'Para a conversa antes de a apagar.');
  bus.emit({ type: 'thread', thread: { ...t, archived: true } });
  json(res, { ok: true });
});
on('POST', '/api/threads/:id/stop', (_q, res, [tid]) => { stop(tid); json(res, { ok: true }); });
on('POST', '/api/threads/:id/approve', async (req, res, [tid]) => {
  const b = await body(req);
  const decision = b.decision === 'deny' ? 'deny' : b.decision === 'always' ? 'always' : 'allow';
  const owner = findThread(tid);
  const asked = readItems(tid).find((x) => x.id === b.itemId);
  if (asked?.kind === 'approval') logActivity({ kind: 'approval', text: `${decision === 'deny' ? 'Recusaste' : decision === 'always' ? 'Permitiste sempre' : 'Permitiste'}: ${asked.title}`, agentId: owner?.agentId });
  answer(tid, b.itemId, decision);
  json(res, { ok: true });
});

on('POST', '/api/threads/:id/answer', async (req, res, [tid]) => {
  const b = await body(req);
  if (typeof b.itemId !== 'string' || typeof b.answer !== 'string' || !b.answer.trim()) throw new HttpError(400, 'falta a resposta');
  answerQuestion(tid, b.itemId, b.answer.trim());
  json(res, { ok: true });
});
on('GET', '/api/pending', (_q, res) => json(res, pendingItems()));

// ── Telemóvel: emparelhar, ver aparelhos, revogar ──
on('GET', '/api/phone-access', (_q, res) => json(res, phoneAccess()));
// QR para instalar a app Android: abre a página do site com a APK e as instruções
let installQr: { url: string; svg: string } | null = null;
on('GET', '/api/phone/install-qr', async (_q, res) => {
  if (!installQr) installQr = { url: ANDROID_PAGE, svg: await QRCode.toString(ANDROID_PAGE, { type: 'svg', margin: 1, color: { dark: '#0f0e0c', light: '#f2ede3' } }) };
  json(res, installQr);
});
on('POST', '/api/phone-access', async (req, res) => {
  const b = await body(req);
  const enabled = !!b.enabled;
  if (enabled) {
    try { await startPhone(); } catch (e) { throw new HttpError(500, (e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? 'A porta do telemóvel está ocupada por outra app.' : (e as Error).message); }
  } else stopPhone();
  db.settings.phoneAccess = enabled;
  save();
  bus.emit({ type: 'settings', settings: publicSettings() });
  json(res, phoneAccess());
});
on('POST', '/api/phone-access/pair', async (_q, res) => {
  if (!phoneAccess().enabled) throw new HttpError(400, 'Liga primeiro o acesso do telemóvel.');
  json(res, await createPairing());
});
on('DELETE', '/api/phone-access/devices/:id', (_q, res, [did]) => {
  if (!removeDevice(did)) throw new HttpError(404, 'aparelho não encontrado');
  logActivity({ kind: 'settings', text: 'Removeste um telemóvel' });
  bus.emit({ type: 'phone' });
  json(res, phoneAccess());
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
function cleanSchedule(s: any): Routine['schedule'] {
  if (s?.kind === 'interval') return { kind: 'interval', minutes: Math.max(5, Math.min(60 * 24 * 30, Number(s.minutes) || 60)) };
  if (s?.kind === 'once') {
    const at = Number(s.at);
    if (!Number.isFinite(at) || at < now() - 60_000) throw new HttpError(400, 'a hora tem de ser no futuro');
    return { kind: 'once', at };
  }
  const days = Array.isArray(s?.days) ? [...new Set(s.days.map(Number).filter((d: number) => d >= 0 && d <= 6))] as number[] : undefined;
  return { kind: 'daily', time: /^([01]\d|2[0-3]):[0-5]\d$/.test(s?.time) ? s.time : '09:00', days: days?.length ? days : undefined };
}
on('POST', '/api/routines', async (req, res) => {
  const b = await body(req);
  needAgent(b.agentId);
  const r: Routine = {
    id: id('r_'), agentId: b.agentId, title: String(b.title || 'Rotina').slice(0, 60), prompt: String(b.prompt || ''),
    schedule: cleanSchedule(b.schedule),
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
  const b = await body(req);
  if (b.schedule) b.schedule = cleanSchedule(b.schedule);
  Object.assign(r, pick<Routine>(b, ['title', 'prompt', 'schedule', 'enabled']));
  if (r.schedule.kind === 'once' && b.schedule) r.lastRunAt = null;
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

