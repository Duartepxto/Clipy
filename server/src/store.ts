import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Agent, Artifact, Item, Profile, Proposal, Routine, Team, Thread } from '../../shared/types.ts';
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
}

const STATE_FILE = join(HOME, 'state.json');
const threadFile = (threadId: string) => join(HOME, 'threads', `${threadId}.jsonl`);

function empty(): State {
  return {
    profile: { name: '', onboarded: false, createdAt: now() },
    teams: [], agents: [], threads: [], artifacts: [], proposals: [], routines: [],
  };
}

function load(): State {
  mkdirSync(join(HOME, 'threads'), { recursive: true });
  if (!existsSync(STATE_FILE)) return empty();
  try {
    return { ...empty(), ...JSON.parse(readFileSync(STATE_FILE, 'utf8')) };
  } catch {
    // estado corrompido: guarda uma cópia e começa de novo em vez de rebentar
    writeAtomic(join(HOME, `state.broken-${now()}.json`), readFileSync(STATE_FILE, 'utf8'));
    return empty();
  }
}

export const db: State = load();

let saveTimer: NodeJS.Timeout | null = null;
/** Grava o estado (agrupa escritas próximas). */
export function save(immediate = false): void {
  if (saveTimer) clearTimeout(saveTimer);
  const write = () => { saveTimer = null; writeAtomic(STATE_FILE, JSON.stringify(db, null, 2)); };
  if (immediate) write();
  else saveTimer = setTimeout(write, 150);
}

export const findAgent = (id: string) => db.agents.find((a) => a.id === id);
export const findThread = (id: string) => db.threads.find((t) => t.id === id);
export const findTeam = (id: string) => db.teams.find((t) => t.id === id);

// ── Transcrições: um ficheiro JSONL por conversa, com upserts ────────────
const cache = new Map<string, Map<string, Item>>();

export function readItems(threadId: string): Item[] {
  let m = cache.get(threadId);
  if (!m) {
    m = new Map();
    const f = threadFile(threadId);
    if (existsSync(f)) {
      for (const line of readFileSync(f, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try { const it = JSON.parse(line) as Item; m.set(it.id, it); } catch { /* linha parcial */ }
      }
    }
    cache.set(threadId, m);
  }
  return [...m.values()];
}

/** Guarda um item. Itens a meio de streaming só são escritos quando terminam. */
export function putItem(threadId: string, item: Item): void {
  readItems(threadId);
  cache.get(threadId)!.set(item.id, item);
  if ('streaming' in item && item.streaming) return;
  if (item.kind === 'tool' && item.status === 'running') return;
  appendFileSync(threadFile(threadId), JSON.stringify(item) + '\n');
}

export function getItem(threadId: string, itemId: string): Item | undefined {
  readItems(threadId);
  return cache.get(threadId)!.get(itemId);
}
