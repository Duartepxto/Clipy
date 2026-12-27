import { isQuick, workspacePath } from './bridge.ts';
import { upsertConversationItem } from '../../shared/conversationItems.ts';
// Estado da app: espelho do servidor (via WebSocket) + estado de interface.
import { useRef, useSyncExternalStore } from 'react';
import type { CallInfo } from '../../shared/call-controller.ts';
import type { Snapshot, ProjectServer, SavedLogin, Wake, Agent, Artifact, Channel, EngineInfo, Item, Live, Profile, Project, Proposal, Routine, ServerEvent, Settings, SystemKey, Team, Thread } from '../../shared/types.ts';

export type Panel = SystemKey;

/** Dados a viajar no mapa: uma cadeia de agentes (ex. Clipy → Chief → agente). */
export interface Flow { id: number; path: string[]; color: string; at: number; kind: 'ask' | 'reply' | 'handoff'; label: string }

/** Ferramentas vivas: abrem numa janela ao lado e o chat fica. As restantes (definições) abrem no sítio do chat. */
export const LIVE_PANELS = new Set<string>(['files', 'editor', 'term', 'browser', 'phone', 'changes']);

export interface UiState {
  /** a página atrás da coluna: o mapa, o trabalho de todos ou a semana */
  view: 'map' | 'work' | 'week';
  team: string | null;           // equipa aberta na coluna
  projects: boolean;             // lista de projetos aberta na coluna
  project: string | null;        // projeto aberto na coluna
  colW: number;                 // largura da coluna do chat
  look: string | null;          // artefacto que um agente pediu para veres
  newChannel: boolean;
  channel: string | null;       // canal aberto na coluna
  settingsTab: string;          // separador das definições
  /** janela estreita: a coluna fica escondida e vê-se o agente com a bola à volta */
  colHidden: boolean;
  focus: string | null;          // agente em foco no mapa
  panel: Panel | null;           // painel aberto no palco (ao lado da coluna)
  chatOpen: boolean;
  thread: Record<string, string | null>; // conversa aberta por agente
  stage: { artifactId: string } | null;
  palette: boolean;
  inbox: boolean;
  settings: boolean;
  newAgent: { teamId: string | null } | null;
  recipient: string | null;      // destinatário do compositor do mapa
  seen: Record<string, true>;    // artefactos já vistos
}

export interface State {
  connected: boolean;
  loaded: boolean;
  profile: Profile;
  teams: Team[];
  agents: Agent[];
  threads: Thread[];
  artifacts: Artifact[];
  proposals: Proposal[];
  routines: Routine[];
  projects: Project[];
  servers: ProjectServer[];
  wakes: Wake[];
  logins: SavedLogin[];
  channels: Channel[];
  settings: Settings;
  live: Record<string, Live>;
  engines: EngineInfo[];
  host: Snapshot['host'];
  items: Record<string, Item[]>;
  flows: Flow[];
  /** chamada de voz em curso (o motor está em call.ts) */
  call: CallInfo | null;
  ui: UiState;
}

const DEFAULT_CLIENT_SETTINGS: Settings = {
  aboutMe: '', defaultEngine: 'claude', defaultEffort: 'medium', parallelThreads: 4, autoRetry: true, archiveAfterDays: 0, launchAtLogin: false, phoneAccess: false, phoneScreen: false,
  theme: 'brasa', font: 'geist', fontSize: 14, toolSteps: 'collapsed', sendKey: 'enter', sounds: true, notifications: true, reduceMotion: false, weeklyTokenLimit: 5_000_000, incidentsToClipy: true, midTurn: 'steer', compactIdle: true, tidyMemory: true, sharedMcpServers: [], keys: {},
};

let state: State = {
  connected: false, loaded: false,
  profile: { name: '', onboarded: false, createdAt: 0 },
  teams: [], agents: [], threads: [], artifacts: [], proposals: [], routines: [], projects: [], servers: [], wakes: [], logins: [], channels: [], settings: DEFAULT_CLIENT_SETTINGS, live: {}, engines: [],
  host: { platform: '', home: '', version: '' },
  items: {}, flows: [], call: null,
  ui: { view: 'map', team: null, projects: false, project: null, colW: loadColW(), look: null, newChannel: false, channel: null, settingsTab: 'perfil', colHidden: false, focus: null, panel: null, chatOpen: false, thread: {}, stage: null, palette: false, inbox: false, settings: false, newAgent: null, recipient: null, seen: loadSeen() },
};

const COL_MIN = 340;
function loadColW(): number {
  try { const n = Number(localStorage.getItem('clipy.colW')); if (n >= COL_MIN && n <= 1200) return n; } catch { /* sem storage */ }
  return 540;
}
export const colMax = () => Math.min(980, Math.round(window.innerWidth * 0.66));
/** Muda a largura da coluna do chat (arrastar ou botão maior/menor). */
export function setColW(w: number) {
  const n = Math.round(Math.max(COL_MIN, Math.min(colMax(), w)));
  try { localStorage.setItem('clipy.colW', String(n)); } catch { /* sem storage */ }
  setUi({ colW: n });
}

function loadSeen(): Record<string, true> {
  try { return JSON.parse(localStorage.getItem('clipy.seen') || '{}'); } catch { return {}; }
}

const subs = new Set<() => void>();
export const getState = () => state;
export function setState(fn: (s: State) => Partial<State>) {
  state = { ...state, ...fn(state) };
  for (const s of subs) s();
}
export function setUi(patch: Partial<UiState> | ((u: UiState) => Partial<UiState>)) {
  setState((s) => {
    const p = typeof patch === 'function' ? patch(s.ui) : patch;
    // abrir alguma coisa (chat, painel, canal…) volta a mostrar a coluna numa janela estreita
    const opens = p.colHidden === undefined && (p.chatOpen || p.panel || p.channel || p.newAgent || p.newChannel || p.projects || p.settingsTab !== undefined && p.settingsTab !== s.ui.settingsTab);
    return { ui: { ...s.ui, ...p, ...(opens ? { colHidden: false } : {}) } };
  });
}
const subscribe = (cb: () => void) => { subs.add(cb); return () => { subs.delete(cb); }; };
export const subscribeStore = subscribe;

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** Seleciona parte do estado; resultados iguais (comparação rasa) não re-renderizam. */
export function useStore<T>(sel: (s: State) => T): T {
  const cache = useRef<{ v: T } | null>(null);
  const get = () => {
    const v = sel(state);
    if (cache.current && shallowEqual(cache.current.v, v)) return cache.current.v;
    cache.current = { v };
    return v;
  };
  return useSyncExternalStore(subscribe, get);
}

// ── API ──────────────────────────────────────────────────────────────────
export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(workspacePath(path), {
    method,
    headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Clipy': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data as { error?: string }).error || `Error ${r.status}`);
  return data as T;
}

const upsert = <T extends { id: string }>(list: T[], x: T) => {
  const i = list.findIndex((y) => y.id === x.id);
  if (i < 0) return [...list, x];
  const next = list.slice();
  next[i] = x;
  return next;
};

let flowSeq = 0;
const brief = (s: string, n = 34) => { const c = s.replace(/[`*_#>]/g, '').replace(/\s+/g, ' ').trim(); return c.length > n ? c.slice(0, n - 1) + '…' : c; };
function pushFlow(path: string[], color: string, kind: Flow['kind'], label: string) {
  if (path.length < 2) return;
  const f: Flow = { id: ++flowSeq, path, color, at: Date.now(), kind, label };
  setState((s) => ({ flows: [...s.flows.filter((x) => Date.now() - x.at < 5000), f] }));
}

// só em desenvolvimento: para testar e gravar as animações sem mandar mensagens reais
if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) (window as unknown as Record<string, unknown>).__clipy = { pushFlow, routeTo: (id: string) => routeTo(id), getState: () => state, setState };

/** O caminho que um pedido faz no mapa: tu (Clipy) → Chief da equipa → agente. */
function routeTo(agentId: string): string[] {
  const central = state.agents.find((a) => a.central);
  const a = state.agents.find((x) => x.id === agentId);
  if (!central || !a || a.central) return [];
  const team = state.teams.find((t) => t.id === a.teamId);
  return team?.chiefId && team.chiefId !== a.id ? [central.id, team.chiefId, a.id] : [central.id, a.id];
}

function flowFor(threadId: string, item: Item) {
  const t = state.threads.find((x) => x.id === threadId);
  if (!t) return;
  const a = state.agents.find((x) => x.id === t.agentId);
  if (!a) return;
  if (item.kind === 'user' && !item.from) pushFlow(routeTo(a.id), '#ffb04d', 'ask', `“${brief(item.text, 30)}”`);
  else if (item.kind === 'turn' && t.origin?.kind !== 'agent') {
    // o texto da resposta: da conversa, se estiver carregada, ou a 1.ª frase que o mapa já mostra;
    // nunca a palavra "resposta", que repetia a pílula de chegada ("✓ resposta")
    const last = [...(state.items[threadId] || [])].reverse().find((x) => x.kind === 'text');
    const said = last && last.kind === 'text' ? last.text : state.live[a.id]?.bubble || '';
    pushFlow(routeTo(a.id).reverse(), a.color, 'reply', said ? brief(said) : '');
  }
}

// ── Voz: lê as respostas dos agentes que têm "ler em voz alta" ligado ──
const spoken = new Set<string>();
function speakItem(threadId: string, item: Item) {
  if (isQuick || item.kind !== 'text' || item.streaming || spoken.has(item.id) || typeof speechSynthesis === 'undefined' || state.call) return;
  const t = state.threads.find((x) => x.id === threadId);
  const a = t && state.agents.find((x) => x.id === t.agentId);
  if (!a?.speak) return;
  spoken.add(item.id);
  const u = new SpeechSynthesisUtterance(item.text.replace(/```[\s\S]*?```/g, ' (code) ').replace(/[*_#>`|]/g, '').slice(0, 1200));
  const v = speechSynthesis.getVoices().find((x) => x.name === a.voice);
  if (v) { u.voice = v; u.lang = v.lang; }
  speechSynthesis.speak(u);
}
function onEvent(e: ServerEvent) {
  switch (e.type) {
    case 'snapshot': {
      const d = e.data;
      const first = !state.loaded;
      setState(() => ({ ...d, loaded: true }));
      if (first) openFromHash();
      break;
    }
    case 'agent': setState((s) => ({ agents: upsert(s.agents, e.agent) })); break;
    case 'agent:removed': setState((s) => ({ agents: s.agents.filter((a) => a.id !== e.id), ui: s.ui.focus === e.id ? { ...s.ui, focus: null, panel: null } : s.ui })); break;
    case 'team': setState((s) => ({ teams: upsert(s.teams, e.team) })); break;
    case 'team:removed': setState((s) => ({ teams: s.teams.filter((t) => t.id !== e.id) })); break;
    case 'thread': {
      const isNew = !state.threads.some((t) => t.id === e.thread.id);
      setState((s) => ({ threads: e.thread.archived ? s.threads.filter((t) => t.id !== e.thread.id) : upsert(s.threads, e.thread) }));
      // uma conversa nova tua (ex.: começada no telemóvel) aparece logo se estiveres a olhar para uma conversa vazia desse agente
      const a = e.thread.agentId;
      if (isNew && (!e.thread.origin || e.thread.origin.kind === 'user') && state.ui.focus === a && !state.ui.thread[a]) setThread(a, e.thread.id);
      break;
    }
    case 'item': {
      const list = state.items[e.threadId];
      const isNew = !list?.some((x) => x.id === e.item.id);
      if (list) setState((s) => ({ items: { ...s.items, [e.threadId]: upsertConversationItem(s.items[e.threadId] || [], e.item) } }));
      if (isNew) flowFor(e.threadId, e.item);
      if (isNew && e.item.kind === 'turn') routineDone(e.threadId);
      speakItem(e.threadId, e.item);
      break;
    }
    case 'live': setState((s) => ({ live: { ...s.live, [e.agentId]: e.live } })); notifyLive(e.agentId, e.live); break;
    case 'artifact': {
      const fresh = !state.artifacts.some((x) => x.id === e.artifact.id);
      setState((s) => ({ artifacts: upsert(s.artifacts, e.artifact) }));
      if (fresh && e.artifact.look) lookAt(e.artifact);
      break;
    }
    case 'proposal': setState((s) => ({ proposals: upsert(s.proposals, e.proposal) })); break;
    case 'routine': setState((s) => ({ routines: upsert(s.routines, e.routine) })); break;
    case 'routine:removed': setState((s) => ({ routines: s.routines.filter((r) => r.id !== e.id) })); break;
    case 'project': setState((s) => ({ projects: upsert(s.projects, e.project) })); break;
    case 'project:removed': setState((s) => ({ projects: s.projects.filter((p) => p.id !== e.id), ui: s.ui.project === e.id ? { ...s.ui, project: null } : s.ui })); break;
    case 'server': setState((s) => ({ servers: upsert(s.servers, e.server) })); break;
    case 'server:removed': setState((s) => ({ servers: s.servers.filter((x) => x.id !== e.id) })); break;
    case 'wakes': setState(() => ({ wakes: e.wakes })); break;
    case 'logins': setState(() => ({ logins: e.logins })); break;
    case 'profile': setState(() => ({ profile: e.profile })); break;
    case 'settings': setState(() => ({ settings: e.settings })); break;
    case 'channel': setState((s) => ({ channels: upsert(s.channels, e.channel) })); break;
    case 'channel:removed': setState((s) => ({ channels: s.channels.filter((c) => c.id !== e.id), ui: s.ui.channel === e.id ? { ...s.ui, channel: null } : s.ui })); break;
    case 'engines': setState(() => ({ engines: e.engines })); break;
    case 'handoff': {
      const from = state.agents.find((a) => a.id === e.from);
      pushFlow([e.from, e.to], from?.color || (state.channels.some((c) => c.id === e.from) ? '#7db4ff' : '#fff'), 'handoff', e.text ? brief(e.text) : '');
      break;
    }
  }
}

// notificações do sistema quando a janela não está em foco
const prevState: Record<string, string> = {};
function notifyLive(agentId: string, l: Live) {
  const before = prevState[agentId];
  prevState[agentId] = l.state;
  if (isQuick || before === l.state) return;
  if (l.state === 'ask' && state.settings.sounds) chime();
  if (document.hasFocus() || !state.settings.notifications || typeof Notification === 'undefined') return;
  const a = state.agents.find((x) => x.id === agentId);
  if (!a) return;
  // o fim de uma rotina avisa à parte (routineDone), e só se houver novidades
  const latest = state.threads.filter((t) => t.agentId === agentId).sort((x, y) => y.updatedAt - x.updatedAt)[0];
  if (l.state !== 'ask' && l.state !== 'stalled' && latest?.origin?.kind === 'routine') return;
  const body = l.state === 'ask' ? `${a.name} needs you.` : l.state === 'happy' && before === 'work' || before === 'talk' && l.state === 'happy' ? `${a.name} is done.` : l.state === 'stalled' ? `${a.name} stopped with an error.` : null;
  if (!body) return;
  const show = () => { const n = new Notification('Clipy', { body, silent: l.state !== 'ask' }); n.onclick = () => { window.focus(); openAgent(agentId); }; };
  if (Notification.permission === 'granted') show();
  else if (Notification.permission !== 'denied') void Notification.requestPermission().then((p) => p === 'granted' && show());
}

/** Uma rotina acabou: se não foi arquivada (rotina silenciosa sem nada a dizer), avisa com o título. */
function routineDone(threadId: string) {
  if (isQuick) return;
  setTimeout(() => {
    const t = state.threads.find((x) => x.id === threadId);
    if (!t || t.archived || t.origin?.kind !== 'routine') return;
    const r = state.routines.find((x) => x.id === (t.origin as { routineId: string }).routineId);
    const a = state.agents.find((x) => x.id === t.agentId);
    if (!a || document.hasFocus() || !state.settings.notifications || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const n = new Notification('Clipy', { body: `${a.name} · ${r?.title || t.title}: ready to read`, silent: true });
    n.onclick = () => { window.focus(); openAgent(a.id); setThread(a.id, threadId); };
  }, 2000);
}

/** O agente pede que vejas algo: abre logo se estás com ele, senão avisa. */
function lookAt(art: { id: string; agentId: string; title: string }) {
  if (isQuick) return;
  const a = state.agents.find((x) => x.id === art.agentId);
  if (state.ui.focus === art.agentId && document.hasFocus()) { showArtifact(art.id); return; }
  setUi({ look: art.id });
  if (state.settings.sounds) chime();
  if (document.hasFocus() || !state.settings.notifications || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const n = new Notification('Clipy', { body: `${a?.name || 'An agent'} wants you to see: ${art.title}` });
  n.onclick = () => { window.focus(); showArtifact(art.id); };
}

/** Som suave (WebAudio, sem ficheiros) para quando um agente precisa de ti. */
let audio: AudioContext | null = null;
function chime() {
  try {
    audio ||= new AudioContext();
    const t = audio.currentTime;
    [660, 880].forEach((f, i) => {
      const o = audio!.createOscillator(), g = audio!.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t + i * 0.12); g.gain.linearRampToValueAtTime(0.07, t + i * 0.12 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 0.5);
      o.connect(g).connect(audio!.destination); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.55);
    });
  } catch { /* sem áudio */ }
}

let ws: WebSocket | null = null;
let retry = 0;
export function connect() {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${workspacePath('/ws')}`;
  ws = new WebSocket(url);
  ws.onopen = () => { retry = 0; setState(() => ({ connected: true })); refetchOpenThreads(); };
  ws.onmessage = (m) => { try { onEvent(JSON.parse(m.data)); } catch (err) { console.error(err); } };
  ws.onclose = () => {
    setState(() => ({ connected: false }));
    setTimeout(connect, Math.min(5000, 400 * 2 ** retry++));
  };
}

function refetchOpenThreads() {
  for (const tid of Object.keys(state.items)) void loadThread(tid, true).catch(() => {});
}

export async function loadThread(threadId: string, force = false) {
  if (state.items[threadId] && !force) return;
  const items = await api<Item[]>('GET', `/api/threads/${threadId}/items`);
  setState((s) => ({ items: { ...s.items, [threadId]: items } }));
}

// ── Ações de interface ───────────────────────────────────────────────────
export function openAgent(agentId: string, panel: Panel | null = null) {
  const threads = state.threads.filter((t) => t.agentId === agentId).sort((a, b) => b.updatedAt - a.updatedAt);
  const current = state.ui.thread[agentId] !== undefined ? state.ui.thread[agentId] : threads.find((t) => !t.origin || t.origin.kind === 'user')?.id ?? null;
  if (current) void loadThread(current);
  setUi((u) => ({ view: 'map', team: null, projects: false, project: null, channel: null, settings: false, focus: agentId, chatOpen: true, colHidden: !panel, panel, stage: null, recipient: agentId, thread: { ...u.thread, [agentId]: current }, palette: false, inbox: false }));
}

/** Projetos abrem na coluna, por cima do mapa: a lista, ou um projeto. */
export function openProjects(projectId: string | null = null) {
  setUi({ view: 'map', team: null, projects: true, project: projectId, focus: null, panel: null, stage: null, chatOpen: false, channel: null, newChannel: false, newAgent: null, settings: false, palette: false, inbox: false });
}
export const openProject = (projectId: string) => openProjects(projectId);

export function closeFocus() {
  setUi({ view: 'map', team: null, projects: false, project: null, focus: null, panel: null, stage: null, chatOpen: false, channel: null, newChannel: false, settings: false });
}

/** As definições vivem à volta do Clipy: a câmara voa até ele e a página abre na coluna. */
export function openSettings(tab?: string) {
  const central = state.agents.find((a) => a.central);
  setUi((u) => ({ view: 'map', team: null, projects: false, project: null, settings: true, settingsTab: tab || (u.settingsTab && u.settingsTab !== 'perfil' && u.settingsTab !== 'conta' ? u.settingsTab : 'telemovel'), focus: central?.id ?? u.focus, colHidden: !tab, panel: null, stage: null, chatOpen: false, channel: null, newChannel: false, newAgent: null, palette: false, inbox: false }));
}
export function closeSettings() {
  setUi((u) => ({ settings: false, chatOpen: !!u.focus }));
}

/** A equipa abre na coluna; no mapa, os outros ficam mais apagados. */
export function openTeam(teamId: string) {
  closeFocus();
  setUi({ team: teamId, newAgent: null });
}
export function openView(view: UiState['view']) {
  closeFocus();
  setUi({ view, newAgent: null });
}

export function openChannel(channelId: string) {
  const ch = state.channels.find((c) => c.id === channelId);
  if (ch) void loadThread(ch.threadId);
  setUi({ view: 'map', team: null, projects: false, project: null, channel: channelId, focus: null, panel: null, stage: null, chatOpen: false, settings: false, newAgent: null, palette: false, inbox: false });
}

export function setThread(agentId: string, threadId: string | null) {
  if (threadId) void loadThread(threadId);
  setUi((u) => ({ thread: { ...u.thread, [agentId]: threadId } }));
}

export async function sendMessage(agentId: string, text: string, files: string[] = [], voice = false, queue = false) {
  const threadId = state.ui.thread[agentId] ?? null;
  const r = await api<{ threadId: string }>('POST', '/api/send', { agentId, threadId, text, files, voice, queue });
  if (r.threadId !== threadId) {
    setState((s) => ({ items: { ...s.items, [r.threadId]: s.items[r.threadId] || [] } }));
    setUi((u) => ({ thread: { ...u.thread, [agentId]: r.threadId } }));
    void loadThread(r.threadId, true);
  }
  return r.threadId;
}

export function showArtifact(artifactId: string) {
  const a = state.artifacts.find((x) => x.id === artifactId);
  if (!a) return;
  const seen = { ...state.ui.seen, [artifactId]: true as const };
  try { localStorage.setItem('clipy.seen', JSON.stringify(seen)); } catch { /* sem storage */ }
  if (state.ui.focus !== a.agentId) openAgent(a.agentId);
  setUi({ stage: { artifactId }, panel: null, seen, look: null });
}

/** Links diretos: #agent=<id>[&panel=sheet] ou #artifact=<id> (notificações, capturas). */
function openFromHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const art = h.get('artifact');
  const ag = h.get('agent');
  if (h.has('settings')) setTimeout(() => openSettings(h.get('settings') || 'telemovel'), 50);
  else if (h.has('newagent')) setTimeout(() => setUi({ newAgent: { teamId: null } }), 50);
  else if (h.get('channel')) setTimeout(() => openChannel(h.get('channel')!), 50);
  else if (art) setTimeout(() => showArtifact(art), 50);
  else if (ag) setTimeout(() => openAgent(ag, (h.get('panel') as Panel) || null), 50);
}

export const agentById =(id: string | null | undefined) => state.agents.find((a) => a.id === id);
