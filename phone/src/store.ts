import { conversationItems, upsertConversationItem } from '../../shared/conversationItems.ts';
// Estado da app do telemóvel: chave do aparelho, ligação em tempo real ao computador e
// as conversas. Mesma forma de pensar da app do computador, mas só o que um telemóvel precisa.
import { useRef, useSyncExternalStore } from 'react';
import { travel } from './motion.ts';
import type { Agent, Artifact, Channel, Item, Live, Profile, Proposal, ServerEvent, Snapshot, Team, Thread } from '../../shared/types.ts';

type PhoneSnap = Omit<Snapshot, 'settings' | 'engines' | 'routines'> & { theme?: string };
export type Status = 'pairing' | 'connecting' | 'online' | 'offline';
export type View = { kind: 'nav' } | { kind: 'approvals' } | { kind: 'chat'; key: string } | { kind: 'settings' } | { kind: 'shown' } | { kind: 'screen' };

export interface State {
  status: Status;
  computer: string;
  profile: Profile;
  teams: Team[];
  agents: Agent[];
  threads: Thread[];
  artifacts: Artifact[];
  proposals: Proposal[];
  channels: Channel[];
  live: Record<string, Live>;
  items: Record<string, Item[]>;
  full: Record<string, boolean>;
  /** conversa aberta por agente (se não for a mais recente) */
  openThread: Record<string, string | null>;
  seen: Record<string, number>;
  team: string; // 'home' ou id da equipa
  view: View;
  error: string | null;
}

export const desktopWorkspace = new URLSearchParams(location.search).get('surface') === 'desktop';

const TOKEN_KEY = 'clipy.phone.token';
const SEEN_KEY = 'clipy.phone.seen';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };

let state: State = {
  status: read(TOKEN_KEY) ? 'connecting' : 'pairing', computer: '', profile: { name: '', onboarded: true, createdAt: 0 },
  teams: [], agents: [], threads: [], artifacts: [], proposals: [], channels: [], live: {}, items: {}, full: {}, openThread: {}, team: 'home',
  seen: JSON.parse(read(SEEN_KEY) || '{}'), view: { kind: 'nav' }, error: null,
};
const subs = new Set<() => void>();
export const getState = () => state;
export const subscribeStore = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
function set(p: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof p === 'function' ? p(state) : p) };
  subs.forEach((f) => f());
}
function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** Seleciona parte do estado; listas novas com os mesmos elementos não re-renderizam (nem entram em ciclo). */
export function useStore<T>(sel: (s: State) => T): T {
  const cache = useRef<{ v: T } | null>(null);
  const get = () => {
    const v = sel(state);
    if (cache.current && shallowEqual(cache.current.v, v)) return cache.current.v;
    cache.current = { v };
    return v;
  };
  return useSyncExternalStore(subscribe, get, get);
}

const COOKIE_SESSION = 'cookie';
export const token = () => read(TOKEN_KEY);
const legacyToken = () => token() === COOKIE_SESSION ? null : token();
export function phoneHeaders(): Record<string, string> {
  const credential = legacyToken();
  return credential ? { Authorization: `Bearer ${credential}` } : {};
}

// ── pedidos ──
export class ApiError extends Error { status: number; constructor(m: string, status: number) { super(m); this.status = status; } }
export async function call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, {
    method,
    headers: { ...phoneHeaders(), ...(method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Clipy': '1' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && (data as { error?: string }).error === 'no session') {
    forget();
    throw new ApiError('Your session ended. Pair again.', 401);
  }
  if (!r.ok) throw new ApiError((data as { error?: string }).error || `Erro ${r.status}`, r.status);
  return data as T;
}
/** Endereço para o que o navegador abre sozinho (imagens, iframes) e não pode enviar cabeçalhos. */
export const withToken = (path: string) => legacyToken()
  ? `${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(legacyToken()!)}`
  : path;

// ── emparelhar ──
export function deviceName(): string {
  if (desktopWorkspace) return 'Clipy Desktop';
  const ua = navigator.userAgent;
  const m = /\(([^)]+)\)/.exec(ua)?.[1] || '';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  const android = /Android[^;]*;\s*([^;)]+)/.exec(m)?.[1]?.trim();
  if (/Android/.test(ua)) return android && android !== 'K' ? android : 'Android phone';
  return /Mac/.test(ua) ? 'Mac (navegador)' : /Windows/.test(ua) ? 'Windows (navegador)' : 'Navegador';
}

export async function pair(code: string): Promise<void> {
  const r = await fetch('./p/claim', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Clipy': '1' }, body: JSON.stringify({ code, name: deviceName() }) });
  const data = await r.json().catch(() => ({})) as { token?: string; session?: boolean; error?: string; computer?: string };
  if (!r.ok || (!data.session && !data.token)) throw new Error(data.error || 'Couldn’t pair.');
  write(TOKEN_KEY, data.session ? COOKIE_SESSION : data.token!);
  set({ status: 'connecting', computer: data.computer || '', error: null, view: { kind: 'nav' } });
  connect();
}

export function forget() {
  write(TOKEN_KEY, null);
  ws?.close(); ws = null;
  if (retry) clearTimeout(retry);
  set({ status: 'pairing', agents: [], teams: [], threads: [], channels: [], items: {}, full: {}, live: {}, view: { kind: 'nav' } });
}

// ── ligação em tempo real ──
let ws: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let tries = 0;

export function connect() {
  if (!token() || ws) return;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const sock = new WebSocket(withToken(`${proto}://${location.host}/ws`));
  ws = sock;
  sock.onopen = () => { tries = 0; };
  sock.onmessage = (m) => { try { onEvent(JSON.parse(m.data) as ServerEvent); } catch { /* ignora */ } };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    if (!token()) return;
    set((s) => ({ status: s.status === 'pairing' ? 'pairing' : 'offline' }));
    // se a chave deixou de valer, o servidor responde 401 ao pedido seguinte e voltamos ao emparelhamento
    void call('GET', '/p/me').catch(() => undefined);
    retry = setTimeout(connect, Math.min(8000, 800 * 2 ** tries++));
  };
}

const upsert = <T extends { id: string }>(list: T[], x: T) => (list.some((y) => y.id === x.id) ? list.map((y) => (y.id === x.id ? x : y)) : [...list, x]);

function onEvent(e: ServerEvent) {
  switch (e.type) {
    case 'snapshot': {
      const d = e.data as unknown as PhoneSnap;
      if (d.theme) document.documentElement.dataset.theme = d.theme;
      set({ status: 'online', profile: d.profile, teams: d.teams, agents: d.agents, threads: d.threads, artifacts: d.artifacts, proposals: d.proposals, channels: d.channels, live: d.live, computer: d.profile.name || state.computer });
      void refreshPending();
      void preload();
      break;
    }
    case 'agent': set((s) => ({ agents: upsert(s.agents, e.agent) })); break;
    case 'agent:removed': set((s) => ({ agents: s.agents.filter((a) => a.id !== e.id) })); break;
    case 'team': set((s) => ({ teams: upsert(s.teams, e.team) })); break;
    case 'team:removed': set((s) => ({ teams: s.teams.filter((t) => t.id !== e.id), team: s.team === e.id ? 'home' : s.team })); break;
    case 'thread': set((s) => ({ threads: upsert(s.threads, e.thread) })); break;
    case 'live': {
      const before = state.live[e.agentId]?.pending || 0;
      set((s) => ({ live: { ...s.live, [e.agentId]: e.live } }));
      if (e.live.pending > before) { try { navigator.vibrate?.(60); } catch { /* sem vibração */ } void refreshPending(); }
      break;
    }
    case 'item': set((s) => ({ items: { ...s.items, [e.threadId]: upsertConversationItem(s.items[e.threadId] || [], e.item) } })); break;
    case 'artifact': set((s) => ({ artifacts: upsert(s.artifacts, e.artifact) })); break;
    case 'proposal': set((s) => ({ proposals: upsert(s.proposals, e.proposal) })); break;
    case 'profile': set({ profile: e.profile }); break;
    case 'channel': set((s) => ({ channels: upsert(s.channels, e.channel) })); break;
    case 'channel:removed': set((s) => ({ channels: s.channels.filter((c) => c.id !== e.id) })); break;
    default: break;
  }
}

// ── conversas ──
export async function loadItems(threadId: string, force = false) {
  if (!force && state.full[threadId]) return;
  try {
    const list = await call<Item[]>('GET', `/api/threads/${threadId}/items`);
    set((s) => {
      const byId = new Map(list.map((i) => [i.id, i]));
      for (const i of s.items[threadId] || []) if (!byId.has(i.id)) byId.set(i.id, i);
      return { items: { ...s.items, [threadId]: [...byId.values()].sort((a, b) => a.ts - b.ts) }, full: { ...s.full, [threadId]: true } };
    });
  } catch { /* a ligação volta e tentamos de novo */ }
}

/** Carrega o fim de cada conversa para as listas mostrarem a última mensagem. */
async function preload() {
  const s = state;
  const ids = [...s.agents.map((a) => threadOf(s, a.id)), ...s.channels.map((c) => c.threadId)].filter((x): x is string => !!x);
  for (let i = 0; i < ids.length; i += 4) await Promise.all(ids.slice(i, i + 4).map((t) => loadItems(t)));
}

export async function refreshPending() {
  try {
    const list = await call<{ threadId: string; item: Item }[]>('GET', '/api/pending');
    set((s) => {
      const items = { ...s.items };
      for (const p of list) items[p.threadId] = upsert(items[p.threadId] || [], p.item);
      return { items };
    });
  } catch { /* ignora */ }
}

/** A conversa em que se fala com um agente: a que escolheste, ou a mais recente. */
export function threadOf(s: State, agentId: string): string | null {
  const chosen = s.openThread[agentId];
  if (chosen !== undefined) return chosen;
  // por omissão a conversa mais recente que tu começaste (as de rotinas e colegas ficam na lista de conversas)
  const mine = s.threads.filter((t) => t.agentId === agentId && !t.archived && (!t.origin || t.origin.kind === 'user')).sort((a, b) => b.updatedAt - a.updatedAt);
  return mine[0]?.id || null;
}
export const channelOf = (s: State, key: string) => s.channels.find((c) => c.id === key) || null;
export const keyThread = (s: State, key: string) => channelOf(s, key)?.threadId || threadOf(s, key);

const TABS = ['nav', 'shown', 'approvals', 'settings'];
export function open(view: View) {
  const from = state.view;
  if (from.kind === view.kind && view.kind !== 'chat') return;
  const go = () => set((s) => {
    const seen = { ...s.seen };
    if (view.kind === 'chat') seen[view.key] = Date.now();
    if (view.kind === 'shown') seen.shown = Date.now();
    write(SEEN_KEY, JSON.stringify(seen));
    return { view, seen };
  });
  travel(TABS.includes(from.kind) && TABS.includes(view.kind) ? 'tab' : 'in', view.kind === 'chat' ? view.key : null, go);
  if (view.kind === 'chat') { const t = keyThread(state, view.key); if (t) void loadItems(t, true); }
}
export function back() {
  const v = state.view;
  if (v.kind === 'chat') {
    const seen = { ...state.seen, [v.key]: Date.now() };
    write(SEEN_KEY, JSON.stringify(seen));
    travel('out', v.key, () => set({ seen, view: { kind: 'nav' } }));
  } else if (v.kind === 'screen') travel('out', null, () => set({ view: { kind: 'shown' } }));
  else if (v.kind !== 'nav') travel('tab', null, () => set({ view: { kind: 'nav' } }));
}
/** Voltar: usa o histórico do telemóvel quando há uma entrada nossa, para o botão físico se comportar. */
export function goBack() { if (history.state?.clipy) history.back(); else back(); }
export const setTeam = (team: string) => set({ team });
export function pickThread(agentId: string, threadId: string | null) {
  set((s) => ({ openThread: { ...s.openThread, [agentId]: threadId } }));
  if (threadId) void loadItems(threadId, true);
}

export async function sendMessage(key: string, text: string, voice = false, queue = false) {
  const s = state;
  const ch = channelOf(s, key);
  if (ch) { await call('POST', `/api/channels/${ch.id}/post`, { text }); return; }
  const r = await call<{ threadId: string }>('POST', '/api/send', { agentId: key, text, threadId: threadOf(s, key), voice, queue });
  if (r.threadId && threadOf(state, key) !== r.threadId) pickThread(key, r.threadId);
}
export const stopRun = (threadId: string) => call('POST', `/api/threads/${threadId}/stop`);
export const decide = (threadId: string, itemId: string, decision: 'allow' | 'deny' | 'always') => call('POST', `/api/threads/${threadId}/approve`, { itemId, decision });
export const answerQuestion = (threadId: string, itemId: string, answer: string) => call('POST', `/api/threads/${threadId}/answer`, { itemId, answer });
export const decideProposal = (id: string, accept: boolean) => call('POST', `/api/proposals/${id}`, { accept });

// ── derivados ──
export const agentOf = (s: State, id: string | undefined | null) => s.agents.find((a) => a.id === id) || null;

export interface Pending { threadId: string; agentId: string; item: Extract<Item, { kind: 'approval' | 'question' }> }
export function pendingOf(s: State): Pending[] {
  const out: Pending[] = [];
  const owner = new Map<string, string>();
  for (const t of s.threads) owner.set(t.id, t.agentId);
  for (const [threadId, list] of Object.entries(s.items)) {
    const agentId = owner.get(threadId);
    if (!agentId) continue;
    for (const item of list) if ((item.kind === 'approval' || item.kind === 'question') && item.status === 'pending') out.push({ threadId, agentId, item });
  }
  return out.sort((a, b) => b.item.ts - a.item.ts);
}

export function unreadOf(s: State, key: string): number {
  const t = keyThread(s, key);
  if (!t) return 0;
  const seen = s.seen[key] || 0;
  return (s.items[t] || []).filter((i) => i.ts > seen && (i.kind === 'text' || (i.kind === 'approval' && i.status === 'pending') || (i.kind === 'question' && i.status === 'pending'))).length;
}

/** Texto simples para as pré-visualizações: sem marcas de markdown. */
const plain = (t: string) => t.replace(/```[\s\S]*?```/g, ' code ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#>~|]/g, '').replace(/\s+/g, ' ').trim();

export function lastOf(s: State, key: string): string {
  const t = keyThread(s, key);
  const list = conversationItems((t && s.items[t]) || []);
  const profileName = s.profile.name || 'You';
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    if (m.kind === 'handoff' && m.result) return plain(m.result);
    const mine = (name: string) => name;
    if (m.kind === 'user') return `${mine(m.from && m.from !== profileName ? m.from : 'You')}: ${plain(m.text)}`;
    if (m.kind === 'text') { const who = m.from ? agentOf(s, m.from)?.name : null; return `${who ? who + ': ' : ''}${plain(m.text)}`; }
    if (m.kind === 'approval' && m.status === 'pending') return 'Asks for your approval';
    if (m.kind === 'question' && m.status === 'pending') return m.title;
  }
  // ainda não carregada: o título da conversa diz do que se falou
  const th = t ? s.threads.find((x) => x.id === t) : s.threads.filter((x) => x.agentId === key && !x.archived).sort((a, b) => b.updatedAt - a.updatedAt)[0];
  if (th) return th.origin?.kind === 'agent' && agentOf(s, th.origin.agentId) ? `${agentOf(s, th.origin.agentId)!.name}: ${th.title}` : th.title;
  return 'No messages yet';
}
