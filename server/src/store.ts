import { justDelivered } from '../../shared/conversationItems.ts';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { ActivityEntry, Agent, AgentRequest, Artifact, Channel, Item, PairedDevice, Profile, Project, ProjectServer, Proposal, Routine, Settings, Team, Thread, Wake } from '../../shared/types.ts';
import { now, writeAtomic } from './util.ts';

export const HOME = process.env.CLIPY_HOME || join(homedir(), '.clipy');

interface State {
  profile: Profile;
  teams: Team[];
  agents: Agent[];
  threads: Thread[];
  artifacts: Artifact[];
  proposals: Proposal[];
  routines: Routine[];
  channels: Channel[];
  /** telemóveis emparelhados: guarda-se só o hash da chave */
  devices: (PairedDevice & { tokenHash: string; access?: { audience: string; subject: string }; /** app Android com avisos ligados */ native?: boolean; push?: { endpoint: string; keys: { p256dh: string; auth: string } } })[];
  /** pedidos entre agentes (duráveis) */
  requests: AgentRequest[];
  projects: Project[];
  servers: ProjectServer[];
  wakes: Wake[];
  /** memória já arrumada: assinatura por agente, e o último dia em `day` */
  tidied: Record<string, string>;
  settings: Omit<Settings, 'keys'>;
}

export const DEFAULT_SETTINGS: Omit<Settings, 'keys'> = {
  aboutMe: '', defaultEngine: 'claude', defaultEffort: 'medium', parallelThreads: 4, autoRetry: true, archiveAfterDays: 0, launchAtLogin: false, phoneAccess: false, phoneScreen: false,
  theme: 'brasa', font: 'geist', fontSize: 14, toolSteps: 'collapsed', sendKey: 'enter', sounds: true, notifications: true, reduceMotion: false,
  // ponto de partida para o Claude Pro (o limite real não é público): afina nas definições
  weeklyTokenLimit: 5_000_000,
  incidentsToClipy: true, midTurn: 'steer', compactIdle: true, tidyMemory: true,
  sharedMcpServers: [],
};

const STATE_FILE = join(HOME, 'state.json');
const threadFile = (threadId: string) => join(HOME, 'threads', `${threadId}.jsonl`);

function empty(): State {
  return {
    profile: { name: '', onboarded: false, createdAt: now() },
    teams: [], agents: [], threads: [], artifacts: [], proposals: [], routines: [], channels: [], devices: [], requests: [], projects: [], servers: [], wakes: [], tidied: {}, settings: { ...DEFAULT_SETTINGS },
  };
}

function load(): State {
  mkdirSync(join(HOME, 'threads'), { recursive: true });
  if (!existsSync(STATE_FILE)) return empty();
  try {
    const s = { ...empty(), ...JSON.parse(readFileSync(STATE_FILE, 'utf8')) };
    s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
    for (const agent of s.agents) agent.approvals ??= 'auto';
    return s;
  } catch {
    // estado corrompido: guarda uma cópia e começa de novo em vez de rebentar
    writeAtomic(join(HOME, `state.broken-${now()}.json`), readFileSync(STATE_FILE, 'utf8'));
    return empty();
  }
}

export const db: State = load();

let saveTimer: NodeJS.Timeout | null = null;
let workspaceRevision = 0;
export const workspaceStamp = () => workspaceRevision;
/** Grava o estado (agrupa escritas próximas). */
export function save(immediate = false): void {
  if (!immediate) workspaceRevision++;
  if (saveTimer) clearTimeout(saveTimer);
  const write = () => { saveTimer = null; writeAtomic(STATE_FILE, JSON.stringify(db, null, 2)); };
  if (immediate) write();
  else saveTimer = setTimeout(write, 150);
}

export const findAgent = (id: string) => db.agents.find((a) => a.id === id);
export const findThread = (id: string) => db.threads.find((t) => t.id === id);
export const findTeam = (id: string) => db.teams.find((t) => t.id === id);

// ── Chaves de API (ficheiro à parte; nunca vão para a app) ────────────────
const KEYS_FILE = process.env.CLIPY_KEYS_FILE || join(HOME, 'keys.json');
export function readKeys(): Record<string, string> {
  try { return JSON.parse(readFileSync(KEYS_FILE, 'utf8')); } catch { return {}; }
}
export function writeKeys(k: Record<string, string>) { writeAtomic(KEYS_FILE, JSON.stringify(k, null, 2)); }

// ── Registo de atividade (quem mudou o quê) ──────────────────────────────
const ACTIVITY_FILE = join(HOME, 'activity.jsonl');
export function logActivity(e: Omit<ActivityEntry, 'id' | 'ts'>) {
  const entry: ActivityEntry = { id: Math.random().toString(36).slice(2), ts: now(), ...e };
  appendFileSync(ACTIVITY_FILE, JSON.stringify(entry) + '\n');
  return entry;
}
export function readActivity(limit = 300): ActivityEntry[] {
  if (!existsSync(ACTIVITY_FILE)) return [];
  return readFileSync(ACTIVITY_FILE, 'utf8').trim().split('\n').slice(-limit).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse();
}

// ── Transcrições: um ficheiro JSONL por conversa, com upserts ────────────
const cache = new Map<string, Map<string, Item>>();

function updateLog(items: Map<string, Item>, item: Item) {
  if (justDelivered(items.get(item.id), item)) items.delete(item.id);
  items.set(item.id, item);
}

export function readItems(threadId: string): Item[] {
  let m = cache.get(threadId);
  if (!m) {
    m = new Map();
    const f = threadFile(threadId);
    if (existsSync(f)) {
      for (const line of readFileSync(f, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try { const it = JSON.parse(line) as Item; updateLog(m, it); } catch { /* linha parcial */ }
      }
    }
    cache.set(threadId, m);
  }
  return [...m.values()];
}

/** Guarda um item. Itens a meio de streaming só são escritos quando terminam. */
export function putItem(threadId: string, item: Item): void {
  readItems(threadId);
  updateLog(cache.get(threadId)!, item);
  if ('streaming' in item && item.streaming) return;
  if (item.kind === 'tool' && item.status === 'running') return;
  workspaceRevision++;
  appendFileSync(threadFile(threadId), JSON.stringify(item) + '\n');
}

/** Apaga a transcrição de uma conversa (os ficheiros que o agente criou ficam). */
export function dropItems(threadId: string): void {
  workspaceRevision++;
  cache.delete(threadId);
  rmSync(threadFile(threadId), { force: true });
}

export function getItem(threadId: string, itemId: string): Item | undefined {
  readItems(threadId);
  return cache.get(threadId)!.get(itemId);
}
