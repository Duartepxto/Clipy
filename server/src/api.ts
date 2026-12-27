import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, isAbsolute, join } from 'node:path';
import { homedir, platform } from 'node:os';
import { execFile } from 'node:child_process';
import type { Agent, Channel, Item, McpServer, Routine, Settings, Snapshot, Team } from '../../shared/types.ts';
import { appSlug } from '../../shared/apps.ts';
import { createChannel, postToChannel, removeChannel } from './channels.ts';
import { bus } from './bus.ts';
import { detectEngines, openEngineTerminal } from './engines/index.ts';
import { backupState, redactSecrets } from './redact.ts';
import { isSecretName, isShareablePath, listDir, readText, safeJoin, sendFile } from './files.ts';
import * as android from './android.ts';
import { createDesktopInvite, createPairing, hookBases, phoneAccess, phoneDir, startPhone, stopPhone } from './phone.ts';
import { removeDevice } from './devices.ts';
import { rescheduled, runRoutine } from './routines.ts';
import { createProject, deleteProject, projectGit, updateProject } from './projects.ts';
import { closeTask, createWorktree, mergeWorktree, removeWorktree, worktreeDiff, worktreeStatus } from './worktrees.ts';
import { allLive, askAside, stopBackground, toolsOf, decideApproval, emitItem, answerQuestion, cancelQueued, createThread, deleteThread, editItem, interruptAndSend, isRunning, pendingItems, resetAgent, resumeQueue, send, sendQueuedNow, stop } from './runtime.ts';
import { restore } from './checkpoints.ts';
import { words } from './recall.ts';
import { ensureCentral, newAgent, newTeam, seedStarter } from './seed.ts';
import { readTeamNotes, writeTeamNotes } from './memory.ts';
import { db, DEFAULT_SETTINGS, findAgent, findTeam, findThread, getItem, HOME, logActivity, readActivity, readItems, readKeys, save, writeKeys } from './store.ts';
import { HttpError, id, now, writeAtomic } from './util.ts';
import { canSaveLogins, listLogins, removeLogin, saveLogin } from './logins.ts';
import { hookPath } from './hooks.ts';
import { defineServer, findServer, removeServer, serverLog, startServerProcess, stopServer } from './servers.ts';
import { importFolder, importGithub, listSkills, removeSkill, saveSkill } from './skills.ts';
import { teamRequest } from './scout.ts';
import { cancelWake } from './wakes.ts';
import { transcribe } from './voice.ts';
import { codexPlan } from './engines/codex.ts';
import { usageReport } from './usage.ts';
import { ensureMemory, memoryIndex } from './memory.ts';
import { AGENT_KEYS, applyAgentPatch, createRoutine, createTeam, deleteAgent, deleteRoutine, deleteTeam, KEY_NAMES, patchSettings, pick, publicSettings, updateRoutine, updateTeam } from './actions.ts';
import QRCode from 'qrcode';
import { ANDROID_PAGE } from '../../shared/links.ts';

export const VERSION = '0.10.0';

export { publicSettings };

export function snapshotData(): Omit<Snapshot, 'settings' | 'engines' | 'routines' | 'projects' | 'servers' | 'wakes' | 'logins'> {
  return {
    profile: db.profile, teams: db.teams, agents: db.agents, threads: db.threads.filter((t) => !t.archived),
    artifacts: db.artifacts, proposals: db.proposals, channels: db.channels, live: allLive(),
    host: { platform: platform(), home: homedir(), version: VERSION, vault: canSaveLogins() },
  };
}

export function appSnapshot(engines: Snapshot['engines']): Snapshot {
  return { ...snapshotData(), routines: db.routines, projects: db.projects, servers: db.servers, wakes: db.wakes, logins: listLogins(), settings: publicSettings(), engines };
}

export async function snapshot(): Promise<Snapshot> {
  return appSnapshot(await detectEngines());
}

function body(req: IncomingMessage): Promise<any> {
  return new Promise((ok, fail) => {
    let s = '';
    req.setEncoding('utf8');
    req.on('data', (d) => { s += d; if (s.length > 2_000_000) req.destroy(); });
    req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { fail(new HttpError(400, 'invalid JSON')); } });
    req.on('error', fail);
  });
}

function json(res: ServerResponse, data: unknown, status = 200): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
}


function needAgent(idv: string) { const a = findAgent(idv); if (!a) throw new HttpError(404, 'agent not found'); return a; }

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

// iniciar sessão ou atualizar uma engine: abre um terminal a sério com um comando fixo
on('POST', '/api/engines/:id/terminal', async (req, res, [eid]) => {
  const b = await body(req);
  if (eid !== 'claude' && eid !== 'codex' && eid !== 'opencode') throw new HttpError(404, 'unknown engine');
  openEngineTerminal(eid, b.action === 'update' ? 'update' : 'login');
  json(res, { ok: true });
});

on('POST', '/api/onboard', async (req, res) => {
  const b = await body(req);
  db.profile.name = String(b.name || '').slice(0, 40);
  const engine = b.engine === 'codex' || b.engine === 'opencode' ? b.engine : 'claude';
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
  patchSettings(await body(req));
  json(res, publicSettings());
});
on('PUT', '/api/settings/keys', async (req, res) => {
  const b = await body(req);
  if (!KEY_NAMES.includes(b.name)) throw new HttpError(400, 'unknown key');
  const k = readKeys();
  if (b.value) k[b.name] = String(b.value).trim(); else delete k[b.name];
  writeKeys(k);
  logActivity({ kind: 'settings', text: `${b.value ? 'Saved' : 'Removed'} the ${b.name} key` });
  bus.emit({ type: 'settings', settings: publicSettings() });
  json(res, publicSettings());
});
on('GET', '/api/activity', (_q, res) => json(res, readActivity()));
// uso por agente e por modelo (7 dias), semana atual vs limite e semanas anteriores
on('GET', '/api/usage', async (_q, res) => json(res, { ...usageReport(), codexPlan: await codexPlan() }));
on('POST', '/api/backup', (_q, res) => {
  const dir = join(homedir(), 'Downloads');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `clipy-backup-${new Date().toISOString().slice(0, 10)}.json`);
  const threads = Object.fromEntries(db.threads.map((t) => [t.id, readItems(t.id)]));
  writeAtomic(file, redactSecrets(JSON.stringify({ version: VERSION, at: Date.now(), state: backupState(db), threads }, null, 1)));
  logActivity({ kind: 'backup', text: `Backup saved to ${file}` });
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
  if (members.length < 2) throw new HttpError(400, 'a channel needs at least two agents');
  const rule = ['lead', 'everyone', 'mentions'].includes(b.rule) ? b.rule : 'lead';
  const ch = createChannel(String(b.name || 'channel'), members, rule, b.leadId || null);
  logActivity({ kind: 'channel', text: `Created channel #${ch.name}` });
  json(res, ch);
});
on('PATCH', '/api/channels/:id', async (req, res, [cid]) => {
  const ch = db.channels.find((c) => c.id === cid);
  if (!ch) throw new HttpError(404, 'channel not found');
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
  if (!ch) throw new HttpError(404, 'channel not found');
  const text = String((await body(req)).text || '').trim();
  if (!text) throw new HttpError(400, 'empty message');
  postToChannel(ch, text);
  json(res, { ok: true });
});

// ── Agentes ──
on('POST', '/api/agents', async (req, res) => {
  const b = await body(req);
  if (!b.name) throw new HttpError(400, 'name is missing');
  const a = newAgent({ engine: db.settings.defaultEngine, effort: db.settings.defaultEffort, ...pick<Agent>(b, AGENT_KEYS) } as Agent);
  logActivity({ kind: 'agent', text: `Created ${a.name}`, agentId: a.id });
  save();
  json(res, a);
});
on('PATCH', '/api/agents/:id', async (req, res, [aid]) => {
  const a = needAgent(aid);
  const b = await body(req);
  applyAgentPatch(a, pick<Agent>(b, AGENT_KEYS), 'Changed');
  json(res, a);
});
on('GET', '/api/agents/:id/history', (_q, res, [aid]) => {
  needAgent(aid);
  json(res, readActivity(1500).filter((e) => e.kind === 'agent-edit' && e.agentId === aid).slice(0, 80));
});
on('POST', '/api/agents/:id/undo', async (req, res, [aid]) => {
  const a = needAgent(aid);
  const b = await body(req);
  const entry = readActivity(1500).find((e) => e.id === b.entryId && e.agentId === aid && e.prev);
  if (!entry?.prev) throw new HttpError(404, 'change not found');
  applyAgentPatch(a, entry.prev as Partial<Agent>, 'Undid');
  json(res, a);
});
on('POST', '/api/agents/:id/screen', (_q, res, [aid]) => {
  const a = needAgent(aid);
  const art = { id: id('a_'), agentId: a.id, threadId: '', title: `${a.name}’s screen`, kind: 'screen' as const, createdAt: now() };
  db.artifacts.push(art);
  save();
  bus.emit({ type: 'artifact', artifact: art });
  json(res, art);
});
on('DELETE', '/api/agents/:id', async (_q, res, [aid]) => {
  deleteAgent(needAgent(aid));
  json(res, { ok: true });
});
on('GET', '/api/agents/:id/files', (_q, res, [aid], url) => {
  const a = needAgent(aid);
  const list = listDir(a.cwd, url.searchParams.get('path') || '');
  if (!list) throw new HttpError(404, 'folder not found');
  json(res, { root: a.cwd, entries: list });
});
on('GET', '/api/agents/:id/file', (_q, res, [aid], url) => {
  const a = needAgent(aid);
  const f = readText(a.cwd, url.searchParams.get('path') || '');
  if (!f) throw new HttpError(404, 'file not found');
  json(res, f);
});
on('PUT', '/api/agents/:id/file', async (req, res, [aid]) => {
  const a = needAgent(aid);
  const b = await body(req);
  const rel = String(b.path || '');
  const f = rel ? safeJoin(a.cwd, rel) : null;
  if (!f) throw new HttpError(403, 'outside the agent’s folder');
  if (isSecretName(f)) throw new HttpError(403, 'credentials file');
  mkdirSync(dirname(f), { recursive: true });
  writeAtomic(f, String(b.text ?? '').slice(0, 2_000_000));
  logActivity({ kind: 'agent', text: `You edited ${rel} (${a.name})` });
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
  catch { throw new HttpError(404, 'no phone connected'); }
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
  const want = decodeURIComponent(rel);
  const f = safeJoin(a.cwd, want);
  if (!f) throw new HttpError(403, 'outside the agent’s folder');
  if (!isShareablePath(want)) throw new HttpError(403, 'credentials file hidden');
  sendFile(res, f);
});

// ── Memória: o MEMORY.md do agente (entra no prompt de cada conversa; ver memory.ts) ──
const memoryFile = (a: Agent) => { ensureMemory(a); return memoryIndex(a); };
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
on('GET', '/api/agents/:id/skills', (_q, res, [aid]) => json(res, listSkills(needAgent(aid))));
on('POST', '/api/agents/:id/skills', async (req, res, [aid]) => {
  const a = needAgent(aid);
  const b = await body(req);
  if (typeof b.link === 'string') json(res, { name: await importGithub(a, b.link) });
  else if (typeof b.path === 'string') json(res, { name: importFolder(a, b.path) });
  else json(res, { path: saveSkill(a, b, 'You') });
});
on('DELETE', '/api/agents/:id/skills', async (req, res, [aid]) => { removeSkill(needAgent(aid), String((await body(req)).path || '')); json(res, { ok: true }); });

// ── Servidores de projeto, temporizadores e sessões guardadas ──
const needServer = (sid: string) => { const s = findServer(sid); if (!s) throw new HttpError(404, 'server not found'); return s; };
on('POST', '/api/servers', async (req, res) => { const b = await body(req); json(res, defineServer({ ...b, cwd: String(b.cwd || '') })); });
on('POST', '/api/servers/:id/start', async (_q, res, [sid]) => json(res, await startServerProcess(needServer(sid))));
on('POST', '/api/servers/:id/stop', async (_q, res, [sid]) => { await stopServer(needServer(sid)); json(res, { ok: true }); });
on('GET', '/api/servers/:id/log', (_q, res, [sid]) => { needServer(sid); json(res, { text: serverLog(sid, 600) }); });
on('DELETE', '/api/servers/:id', async (_q, res, [sid]) => { await removeServer(needServer(sid)); json(res, { ok: true }); });
on('DELETE', '/api/wakes/:id', (_q, res, [wid]) => json(res, { ok: cancelWake(wid) }));
on('POST', '/api/logins', async (req, res) => json(res, saveLogin(await body(req))));
on('DELETE', '/api/logins/:id', (_q, res, [lid]) => { removeLogin(lid); json(res, { ok: true }); });
on('POST', '/api/projects/:id/team', (_q, res, [pid]) => {
  const p = db.projects.find((x) => x.id === pid);
  const central = db.agents.find((a) => a.central);
  if (!p || !central) throw new HttpError(404, 'project not found');
  const t = send(central.id, teamRequest(p), { from: 'Clipy' });
  t.title = `A team for ${p.name}`;
  save();
  bus.emit({ type: 'thread', thread: t });
  json(res, { agentId: central.id, threadId: t.id });
});
on('GET', '/api/routines/:id/hook', (req, res, [rid]) => {
  const r = db.routines.find((x) => x.id === rid);
  if (!r || r.schedule.kind !== 'hook') throw new HttpError(404, 'routine not found');
  json(res, { urls: [`http://${req.headers.host}`, ...hookBases()].map((b) => b + hookPath(r)) });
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
  const days = Array.from({ length: 7 }, (_, i) => ({ day: from + i * DAY, turns: 0, tokens: 0, costUsd: 0, ms: 0, missingTokens: false }));
  let tools = 0;
  let missingTokens = false;
  const codexThreads = new Set(db.threads.filter(t => t.agentId === aid && t.engineSessionId?.startsWith('codex:')).map(t => t.id));
  for (const { item, threadId } of agentItems(aid, from)) {
    const d = days[Math.min(6, Math.floor((item.ts - from) / DAY))];
    if (item.kind === 'turn') {
      d.turns++;
      if (codexThreads.has(threadId) && !item.models?.length) {
        d.missingTokens = true;
        missingTokens = true;
      } else d.tokens += item.tokens || 0;
      d.costUsd += item.costUsd || 0;
      d.ms += item.durationMs;
    }
    if (item.kind === 'tool') tools++;
  }
  json(res, { days, tools, missingTokens });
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
  json(res, createTeam(String(b.name || 'Team'), b.color || '#7db4ff'));
});
on('PATCH', '/api/teams/:id', async (req, res, [tid]) => {
  const t = findTeam(tid);
  if (!t) throw new HttpError(404, 'team not found');
  updateTeam(t, await body(req));
  json(res, t);
});
on('GET', '/api/teams/:id/notes', async (_q, res, [tid]) => {
  const t = findTeam(tid);
  if (!t) throw new HttpError(404, 'team not found');
  json(res, { text: readTeamNotes(t) });
});
on('PUT', '/api/teams/:id/notes', async (req, res, [tid]) => {
  const t = findTeam(tid);
  if (!t) throw new HttpError(404, 'team not found');
  writeTeamNotes(t, String((await body(req)).text ?? ''));
  json(res, { ok: true });
});
on('DELETE', '/api/teams/:id', async (_q, res, [tid]) => {
  deleteTeam(tid);
  json(res, { ok: true });
});

// ── Conversas ──
on('POST', '/api/send', async (req, res) => {
  const b = await body(req);
  needAgent(b.agentId);
  const text = String(b.text || '').trim();
  if (!text) throw new HttpError(400, 'empty message');
  const files = Array.isArray(b.files) ? b.files.filter((f: unknown) => typeof f === 'string' && isAbsolute(f as string) && existsSync(f as string)) : [];
  let threadId: string | null = b.threadId || null;
  // tarefa num ramo próprio: cria a conversa com a sua worktree antes da primeira mensagem
  if (!threadId && typeof b.task === 'string') {
    const project = db.projects.find((p) => p.id === b.task);
    if (!project) throw new HttpError(404, 'project not found');
    const wt = await createWorktree(project, text);
    const thread = createThread(b.agentId, text);
    thread.worktree = wt;
    save();
    bus.emit({ type: 'thread', thread });
    threadId = thread.id;
  }
  const t = send(b.agentId, text, { threadId, files, voice: b.voice === true, interrupt: b.interrupt === true, queue: b.queue === true });
  json(res, { threadId: t.id });
});
// pergunta à parte: uma cópia só de leitura responde sem parar o trabalho
on('POST', '/api/threads/:id/aside', async (req, res, [tid]) => {
  if (!findThread(tid)) throw new HttpError(404, 'conversation not found');
  const text = String((await body(req)).text || '').trim();
  if (!text) throw new HttpError(400, 'empty message');
  try { askAside(tid, text.slice(0, 20_000)); } catch (e) { throw new HttpError(409, (e as Error).message); }
  json(res, { threadId: tid });
});
on('POST', '/api/threads/:id/background/stop', (_q, res, [tid]) => {
  if (!stopBackground(tid)) throw new HttpError(409, 'Nothing is running in the background here.');
  json(res, { ok: true });
});
on('GET', '/api/agents/:id/tools', (_q, res, [aid]) => { needAgent(aid); json(res, { tools: toolsOf(aid) }); });
on('POST', '/api/threads/:id/interrupt-send', async (req, res, [tid]) => {
  if (!findThread(tid)) throw new HttpError(404, 'conversation not found');
  const b = await body(req);
  const text = String(b.text || '').trim();
  if (!text) throw new HttpError(400, 'empty message');
  const files = Array.isArray(b.files) ? b.files.filter((f: unknown) => typeof f === 'string' && isAbsolute(f as string) && existsSync(f as string)) : [];
  interruptAndSend(tid, text, files);
  json(res, { threadId: tid });
});
// pesquisa no texto de todas as conversas (a paleta ⌘K): as mensagens que mais batem, mais recentes primeiro
on('GET', '/api/search', (_q, res, _p, url) => {
  const q = words(String(url.searchParams.get('q') || '').slice(0, 200));
  if (!q.length) { json(res, []); return; }
  const need = q.length >= 4 ? 2 : q.length;
  const hits: { threadId: string; agentId: string; itemId: string; ts: number; who: string; snippet: string; score: number }[] = [];
  for (const t of db.threads) {
    for (const it of readItems(t.id)) {
      if (it.kind !== 'user' && it.kind !== 'text') continue;
      const have = new Set(words(it.text));
      const score = q.filter((w) => have.has(w)).length;
      if (score < need) continue;
      const low = it.text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      const at = Math.max(0, low.indexOf(q[0]) - 50);
      hits.push({ threadId: t.id, agentId: t.agentId, itemId: it.id, ts: it.ts, who: it.kind === 'user' ? (it.from || 'you') : (findAgent(t.agentId)?.name || 'agent'), snippet: `${at ? '…' : ''}${it.text.slice(at, at + 160).replace(/\s+/g, ' ')}`, score });
    }
  }
  json(res, hits.sort((a, b) => b.score - a.score || b.ts - a.ts).slice(0, 15).map(({ score: _s, ...h }) => h));
});
// desfazer (e refazer) o que um turno mudou na pasta do agente
on('POST', '/api/threads/:id/checkpoint/:item/:action', async (_q, res, [tid, iid, action]) => {
  const t = findThread(tid);
  const it = t ? readItems(tid).find((x) => x.id === iid) : undefined;
  const a = t ? findAgent(t.agentId) : undefined;
  if (!t || !a || it?.kind !== 'checkpoint') throw new HttpError(404, 'restore point not found');
  if (action !== 'undo' && action !== 'redo') throw new HttpError(400, 'unknown action');
  if (isRunning(tid)) throw new HttpError(409, `Wait for ${a.name} to finish (or stop it) before undoing.`);
  try {
    if (action === 'undo') {
      if (it.undone) throw new HttpError(409, 'Already undone.');
      const r = await restore(a, it.commit);
      editItem(tid, { ...it, undone: true, redo: r.redo });
      logActivity({ kind: 'undo', agentId: a.id, text: `You undid ${r.files.length} file change(s) by ${a.name}` });
      json(res, { files: r.files });
    } else {
      if (!it.undone || !it.redo) throw new HttpError(409, 'Nothing to redo.');
      const r = await restore(a, it.redo);
      editItem(tid, { ...it, undone: false, redo: null });
      logActivity({ kind: 'undo', agentId: a.id, text: `You redid ${r.files.length} file change(s) by ${a.name}` });
      json(res, { files: r.files });
    }
  } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(500, (e as Error).message); }
});
// mensagem na fila: "enviar já" (interrompe o turno atual) ou tirar da fila
on('POST', '/api/threads/:id/queue/resume', (_q, res, [tid]) => {
  if (!resumeQueue(tid)) throw new HttpError(409, 'This conversation has no waiting messages.');
  json(res, { ok: true });
});
on('POST', '/api/threads/:id/queue/:item/now', (_q, res, [tid, iid]) => {
  if (!sendQueuedNow(tid, iid)) throw new HttpError(409, 'That message is no longer in the queue.');
  json(res, { ok: true });
});
on('DELETE', '/api/threads/:id/queue/:item', (_q, res, [tid, iid]) => {
  if (!cancelQueued(tid, iid)) throw new HttpError(409, 'That message is no longer in the queue.');
  json(res, { ok: true });
});
on('GET', '/api/threads/:id/items', (_q, res, [tid]) => json(res, readItems(tid)));
on('PATCH', '/api/threads/:id', async (req, res, [tid]) => {
  const t = findThread(tid);
  if (!t) throw new HttpError(404, 'conversation not found');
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
  if (!t) throw new HttpError(404, 'conversation not found');
  if (!deleteThread(tid)) throw new HttpError(409, 'Stop the conversation before deleting it.');
  bus.emit({ type: 'thread', thread: { ...t, archived: true } });
  json(res, { ok: true });
});
on('POST', '/api/threads/:id/stop', (_q, res, [tid]) => { stop(tid); json(res, { ok: true }); });
on('POST', '/api/threads/:id/approve', async (req, res, [tid]) => {
  const b = await body(req);
  const decision = b.decision === 'deny' ? 'deny' : b.decision === 'always' ? 'always' : 'allow';
  decideApproval(tid, String(b.itemId || ''), decision);
  json(res, { ok: true });
});

on('POST', '/api/threads/:id/answer', async (req, res, [tid]) => {
  const b = await body(req);
  if (typeof b.itemId !== 'string' || typeof b.answer !== 'string' || !b.answer.trim()) throw new HttpError(400, 'answer is missing');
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
    try { await startPhone(); } catch (e) { throw new HttpError(500, (e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? 'The phone port is taken by another app.' : (e as Error).message); }
  } else await stopPhone();
  db.settings.phoneAccess = enabled;
  save();
  bus.emit({ type: 'settings', settings: publicSettings() });
  json(res, phoneAccess());
});
on('POST', '/api/phone-access/desktop-invite', (_q, res) => {
  const invite = createDesktopInvite();
  if (!invite) throw new HttpError(409, 'Turn on Device access and connect this computer to the network.');
  json(res, invite);
});
on('POST', '/api/phone-access/pair', async (_q, res) => {
  if (!phoneAccess().enabled) throw new HttpError(400, 'Turn on phone access first.');
  json(res, await createPairing());
});
on('DELETE', '/api/phone-access/devices/:id', (_q, res, [did]) => {
  if (!removeDevice(did)) throw new HttpError(404, 'device not found');
  logActivity({ kind: 'settings', text: 'You removed a phone' });
  bus.emit({ type: 'phone' });
  json(res, phoneAccess());
});

// ── Propostas do Clipy ──
// cartão de app pedida por um agente: ligar (com os campos que preencheste) ou recusar
on('POST', '/api/threads/:tid/apps/:iid', async (req, res, [tid, iid]) => {
  const it = getItem(tid, iid);
  if (!it || it.kind !== 'app' || it.status !== 'pending') throw new HttpError(404, 'app card not found');
  const agent = findAgent(it.agentId);
  if (!agent) throw new HttpError(404, 'agent not found');
  const b = await body(req);
  if (!b.accept) {
    emitItem(tid, { ...it, status: 'declined' });
    send(findThread(tid)?.agentId || agent.id, `(I decided not to connect ${it.offer.name} for now. Carry on without it, or tell me another way.)`, { threadId: tid });
    return json(res, { ok: true });
  }
  const srv = b.server as McpServer | undefined;
  if (!srv || (srv.type !== 'stdio' && srv.type !== 'http')) throw new HttpError(400, 'missing app settings');
  const list = agent.mcpServers || [];
  const base = appSlug(it.offer.source === 'catalog' ? it.offer.id : it.offer.name);
  let name = base; for (let i = 2; list.some((x) => x.name === name); i++) name = `${base}-${i}`;
  applyAgentPatch(agent, { mcpServers: [...list, { ...srv, name }] }, 'Connected', 'You');
  logActivity({ kind: 'settings', agentId: agent.id, text: `You connected ${it.offer.name} to ${agent.name}` });
  emitItem(tid, { ...it, status: 'added', appName: name });
  const owner = findThread(tid)?.agentId;
  const msg = owner === agent.id
    ? `(${it.offer.name} is connected now: its tools start with "${name}". Carry on with what you were doing.)`
    : `(${it.offer.name} is connected to ${agent.name} now.)`;
  if (owner) send(owner, msg, { threadId: tid });
  json(res, { ok: true, name });
});
on('POST', '/api/proposals/:id', async (req, res, [pid]) => {
  const p = db.proposals.find((x) => x.id === pid);
  if (!p || p.status !== 'pending') throw new HttpError(404, 'proposal not found');
  const b = await body(req);
  if (b.accept) {
    const teamByName = new Map(db.teams.map((t) => [t.name.toLowerCase(), t]));
    for (const t of p.teams) if (!teamByName.has(t.name.toLowerCase())) teamByName.set(t.name.toLowerCase(), newTeam(t.name, t.color));
    const central = db.agents.find((a) => a.central);
    for (const pa of p.agents) {
      const team = pa.team ? teamByName.get(pa.team.toLowerCase()) || (() => { const t = newTeam(pa.team!, pa.color); teamByName.set(pa.team!.toLowerCase(), t); return t; })() : null;
      const folder = db.projects.find((x) => x.path === pa.folder)?.path;
      const a = newAgent({ ...pa, ...(folder ? { cwd: folder } : {}), tagline: pa.tagline || '', teamId: team?.id ?? null, engine: pa.engine || central?.engine }, central?.engine);
      if (team && !team.chiefId) { team.chiefId = a.id; bus.emit({ type: 'team', team }); }
    }
  }
  p.status = b.accept ? 'accepted' : 'declined';
  save();
  bus.emit({ type: 'proposal', proposal: p });
  if (b.accept) send(p.agentId, 'I approved your proposal: the team is on the map now.', { threadId: p.threadId, from: 'Clipy' });
  json(res, p);
});

// ── Artefactos ──
on('GET', '/api/artifacts/:id/raw/*', (_q, res, [aid, rel]) => {
  const art = db.artifacts.find((x) => x.id === aid);
  if (!art?.path) throw new HttpError(404, 'artifact not found');
  // ficheiros relativos (css, imagens de uma página) servem-se da mesma pasta
  const want = decodeURIComponent(rel);
  const base = art.path.split(/[\\/]/).pop();
  const f = !want || want === base ? art.path : safeJoin(dirname(art.path), want);
  if (!f) throw new HttpError(403, 'outside the artifact’s folder');
  if (!isShareablePath(f)) throw new HttpError(403, 'credentials file hidden');
  sendFile(res, f);
});

// ── Rotinas ──
on('POST', '/api/projects', async (req, res) => json(res, createProject(await body(req))));
on('PATCH', '/api/projects/:id', async (req, res, [pid]) => {
  const p = db.projects.find((x) => x.id === pid);
  if (!p) throw new HttpError(404, 'project not found');
  updateProject(p, await body(req));
  json(res, p);
});
on('DELETE', '/api/projects/:id', (_q, res, [pid]) => { deleteProject(pid); json(res, { ok: true }); });
on('GET', '/api/projects/:id/git', async (_q, res, [pid]) => {
  const p = db.projects.find((x) => x.id === pid);
  if (!p) throw new HttpError(404, 'project not found');
  json(res, await projectGit(p));
});

const taskOf = (tid: string) => {
  const t = findThread(tid);
  if (!t?.worktree) throw new HttpError(404, 'this conversation has no branch of its own');
  return { t, wt: t.worktree };
};
on('GET', '/api/threads/:id/task', async (_q, res, [tid]) => { const { wt } = taskOf(tid); json(res, wt.closed ? { files: [], commits: 0, exists: false } : await worktreeStatus(wt)); });
on('GET', '/api/threads/:id/task/diff', async (_q, res, [tid]) => { const { wt } = taskOf(tid); json(res, { diff: wt.closed ? '' : await worktreeDiff(wt) }); });
on('POST', '/api/threads/:id/task/merge', async (_q, res, [tid]) => {
  const { t, wt } = taskOf(tid);
  if (wt.closed) throw new HttpError(409, 'this task is already closed');
  if (isRunning(tid)) throw new HttpError(409, 'wait for the agent to finish, or stop it, before merging');
  const r = await mergeWorktree(wt, t.title);
  if (r.merged) closeTask(tid, 'merged');
  json(res, r);
});
on('POST', '/api/threads/:id/task/discard', async (_q, res, [tid]) => {
  const { wt } = taskOf(tid);
  if (wt.closed) throw new HttpError(409, 'this task is already closed');
  if (isRunning(tid)) throw new HttpError(409, 'stop the agent first');
  await removeWorktree(wt, true);
  closeTask(tid, 'discarded');
  json(res, { ok: true });
});

on('POST', '/api/routines', async (req, res) => {
  const b = await body(req);
  needAgent(b.agentId);
  json(res, createRoutine(b));
});
on('PATCH', '/api/routines/:id', async (req, res, [rid]) => {
  const r = db.routines.find((x) => x.id === rid);
  if (!r) throw new HttpError(404, 'routine not found');
  updateRoutine(r, await body(req));
  json(res, r);
});
on('DELETE', '/api/routines/:id', (_q, res, [rid]) => {
  deleteRoutine(rid);
  json(res, { ok: true });
});
on('POST', '/api/routines/:id/run', (_q, res, [rid]) => {
  const r = db.routines.find((x) => x.id === rid);
  if (!r) throw new HttpError(404, 'routine not found');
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
    if (method !== 'GET' && req.headers['x-clipy'] !== '1') { json(res, { error: 'request refused' }, 403); return true; }
    try { await h(req, res, m.slice(1), url); }
    catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (!res.headersSent) json(res, { error: (e as Error).message }, status);
    }
    return true;
  }
  return false;
}

