// Ações sobre a app (agentes, equipas, definições, rotinas) partilhadas pela
// API (botões da app) e pelas ferramentas do Clipy (agente central), para que
// as duas façam exatamente o mesmo e fiquem no mesmo registo.
import { newHookKey } from './hooks.ts';
import { closeTerminals } from './terminal.ts';
import { mkdirSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import type { Agent, McpServer, Routine, Settings, Team } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { rescheduled } from './routines.ts';
import { budgetChanged, resetAgent, retireAgent } from './runtime.ts';
import { dropCheckpoints } from './checkpoints.ts';
import { checkAgentFolder, newTeam } from './seed.ts';
import { cleanCheck } from './checks.ts';
import { db, DEFAULT_SETTINGS, logActivity, readKeys, save } from './store.ts';
import { HttpError, id, now } from './util.ts';

export const KEY_NAMES = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY', 'GROQ_API_KEY'];
export function publicSettings(): Settings {
  const k = readKeys();
  return { ...db.settings, keys: Object.fromEntries(KEY_NAMES.map((n) => [n, !!k[n]])) };
}

export const AGENT_KEYS: (keyof Agent)[] = ['askPeers', 'alwaysAllow', 'name', 'role', 'tagline', 'shape', 'color', 'teamId', 'engine', 'model', 'effort', 'cwd', 'instructions', 'approvals', 'voice', 'speak', 'web', 'mcpServers', 'memory', 'pos', 'dailyBudgetUsd', 'ownSetup', 'offTools'];
const RESET_KEYS = new Set(['engine', 'model', 'effort', 'cwd', 'approvals', 'instructions', 'name', 'role', 'tagline', 'teamId', 'web', 'mcpServers', 'memory', 'ownSetup', 'offTools']);

export const pick = <T extends object>(src: any, keys: (keyof T)[]): Partial<T> =>
  Object.fromEntries(keys.filter((k) => src?.[k] !== undefined).map((k) => [k, src[k]])) as Partial<T>;

/** Aplica alterações a um agente e regista-as no histórico (com os valores antigos, para desfazer). */
export function applyAgentPatch(a: Agent, patch: Partial<Agent>, verb: string, by?: string) {
  if (patch.engine && patch.engine !== 'codex' && !['low', 'medium', 'high', 'max'].includes(patch.effort || a.effort)) {
    patch.effort = 'medium';
  }
  if (patch.cwd) {
    if (!isAbsolute(patch.cwd)) throw new HttpError(400, 'the folder must be an absolute path');
    checkAgentFolder(patch.cwd);
    mkdirSync(patch.cwd, { recursive: true });
  }
  if ('dailyBudgetUsd' in patch) {
    const v = Number(patch.dailyBudgetUsd);
    patch.dailyBudgetUsd = Number.isFinite(v) && v > 0 ? Math.min(Math.round(v * 100) / 100, 10_000) : undefined;
  }
  if ('offTools' in patch) patch.offTools = Array.isArray(patch.offTools) ? [...new Set(patch.offTools.filter((t): t is string => typeof t === 'string' && /^[\w-]{1,120}$/.test(t)))].slice(0, 200) : undefined;
  const prev: Record<string, unknown> = {}, next: Record<string, unknown> = {};
  for (const k of Object.keys(patch) as (keyof Agent)[]) {
    if (JSON.stringify(a[k]) !== JSON.stringify(patch[k])) { prev[k] = a[k] ?? null; next[k] = patch[k] ?? null; }
  }
  Object.assign(a, patch);
  if (Object.keys(patch).some((k) => RESET_KEYS.has(k))) resetAgent(a.id);
  if ('dailyBudgetUsd' in patch) budgetChanged(a.id);
  save();
  bus.emit({ type: 'agent', agent: a });
  const keys = Object.keys(prev).filter((k) => k !== 'pos');
  if (keys.length) logActivity({ kind: 'agent-edit', agentId: a.id, text: `${by ? `${by}: ` : ''}${verb}: ${keys.join(', ')}`, prev, next });
  return keys;
}

export function deleteAgent(a: Agent, by?: string) {
  if (a.central) throw new HttpError(400, 'Clipy can’t be deleted');
  retireAgent(a.id);
  dropCheckpoints(a);
  db.agents = db.agents.filter((x) => x.id !== a.id);
  logActivity({ kind: 'agent', text: `${by ? `${by} ` : ''}Deleted ${a.name}` });
  for (const c of db.channels) c.memberIds = c.memberIds.filter((m) => m !== a.id);
  for (const t of db.teams) if (t.chiefId === a.id) { t.chiefId = null; bus.emit({ type: 'team', team: t }); }
  db.routines = db.routines.filter((r) => r.agentId !== a.id);
  db.wakes = db.wakes.filter((w) => w.agentId !== a.id);
  closeTerminals(a.id);
  save();
  bus.emit({ type: 'wakes', wakes: db.wakes });
  bus.emit({ type: 'agent:removed', id: a.id });
}

/** Muda definições gerais (só chaves conhecidas, com o tipo certo). Devolve as que mudaram. */
export function patchSettings(b: Record<string, unknown>, by?: string): string[] {
  const changed: string[] = [];
  for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof typeof DEFAULT_SETTINGS)[]) {
    if (k === 'phoneAccess' || k === 'sharedMcpServers' || b[k] === undefined || typeof b[k] !== typeof DEFAULT_SETTINGS[k]) continue;
    if ((db.settings as Record<string, unknown>)[k] === b[k]) continue;
    (db.settings as Record<string, unknown>)[k] = b[k];
    changed.push(k);
  }
  if (!by && Array.isArray(b.sharedMcpServers)) {
    const shared = new Map<string, McpServer>();
    for (const entry of b.sharedMcpServers) {
      if (!entry || typeof entry.name !== 'string' || !/^[\w-]{1,64}$/.test(entry.name) || ['clipy', 'clipy_browser'].includes(entry.name)) throw new HttpError(400, 'Invalid shared app name');
      if (entry.type === 'http' && typeof entry.url === 'string' && /^https?:\/\//i.test(entry.url)) {
        shared.set(entry.name, { name: entry.name, type: 'http', url: entry.url });
      } else if (entry.type === 'stdio' && typeof entry.command === 'string' && entry.command && Array.isArray(entry.args) && entry.args.every((arg: unknown) => typeof arg === 'string')) {
        shared.set(entry.name, { name: entry.name, type: 'stdio', command: entry.command, args: entry.args });
      } else throw new HttpError(400, 'Provide an HTTP address or a local command');
    }
    db.settings.sharedMcpServers = [...shared.values()];
    changed.push('sharedMcpServers');
  }
  if (db.settings.midTurn !== 'queue') db.settings.midTurn = 'steer';
  db.settings.parallelThreads = Math.max(1, Math.min(12, Math.round(db.settings.parallelThreads)));
  db.settings.fontSize = Math.max(12, Math.min(18, Math.round(db.settings.fontSize)));
  db.settings.weeklyTokenLimit = Math.max(100_000, Math.round(db.settings.weeklyTokenLimit));
  save();
  if (changed.length) logActivity({ kind: 'settings', text: `${by ? `${by}: ` : ''}Settings changed: ${changed.join(', ')}` });
  bus.emit({ type: 'settings', settings: publicSettings() });
  return changed;
}

export function createTeam(name: string, color: string): Team {
  const t = newTeam(name.slice(0, 24) || 'Team', /^#[0-9a-f]{6}$/i.test(color) ? color : '#7db4ff');
  save();
  return t;
}
export function updateTeam(t: Team, patch: Partial<Team>) {
  Object.assign(t, pick<Team>(patch, ['name', 'color', 'chiefId']));
  save();
  bus.emit({ type: 'team', team: t });
}
export function deleteTeam(teamId: string) {
  db.teams = db.teams.filter((t) => t.id !== teamId);
  for (const a of db.agents) if (a.teamId === teamId) { a.teamId = null; bus.emit({ type: 'agent', agent: a }); }
  save();
  bus.emit({ type: 'team:removed', id: teamId });
}

// ── Rotinas ──
export function cleanSchedule(s: any): Routine['schedule'] {
  if (s?.kind === 'interval') return { kind: 'interval', minutes: Math.max(5, Math.min(60 * 24 * 30, Number(s.minutes) || 60)) };
  if (s?.kind === 'hook') return { kind: 'hook', key: /^[\w-]{24,64}$/.test(s.key) ? s.key : newHookKey() };
  if (s?.kind === 'once') {
    const at = Number(s.at);
    if (!Number.isFinite(at) || at < now() - 60_000) throw new HttpError(400, 'the time must be in the future');
    return { kind: 'once', at };
  }
  const days = Array.isArray(s?.days) ? [...new Set(s.days.map(Number).filter((d: number) => d >= 0 && d <= 6))] as number[] : undefined;
  return { kind: 'daily', time: /^([01]\d|2[0-3]):[0-5]\d$/.test(s?.time) ? s.time : '09:00', days: days?.length ? days : undefined };
}
export function createRoutine(b: { agentId: string; title?: string; prompt?: string; schedule?: unknown; enabled?: boolean; quiet?: boolean; light?: boolean; check?: unknown }): Routine {
  const check = cleanCheck(b.check);
  const r: Routine = {
    id: id('r_'), agentId: b.agentId, title: String(b.title || 'Routine').slice(0, 60), prompt: String(b.prompt || ''),
    schedule: cleanSchedule(b.schedule), enabled: b.enabled !== false, ...(b.quiet ? { quiet: true } : {}), ...(b.light ? { light: true } : {}), ...(check ? { check } : {}), lastRunAt: null, createdAt: now(),
  };
  db.routines.push(r);
  save();
  bus.emit({ type: 'routine', routine: r });
  return r;
}
export function updateRoutine(r: Routine, b: any) {
  if (b.schedule) b.schedule = cleanSchedule(b.schedule);
  // outro trabalho ou outra verificação: o que já foi visto deixa de contar
  if (b.check !== undefined || (b.prompt !== undefined && b.prompt !== r.prompt)) delete r.seen;
  if (b.check !== undefined) { const check = cleanCheck(b.check); if (check) r.check = check; else delete r.check; }
  Object.assign(r, pick<Routine>(b, ['title', 'prompt', 'schedule', 'enabled', 'quiet', 'light']));
  if (r.schedule.kind === 'once' && b.schedule) r.lastRunAt = null;
  rescheduled(r.id);
  save();
  bus.emit({ type: 'routine', routine: r });
}
export function deleteRoutine(routineId: string) {
  db.routines = db.routines.filter((r) => r.id !== routineId);
  save();
  bus.emit({ type: 'routine:removed', id: routineId });
}
