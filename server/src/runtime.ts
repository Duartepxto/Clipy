// Runtime: liga cada conversa a uma sessão de engine, transforma os eventos
// da engine em itens da transcrição e mantém o estado vivo de cada agente.
import type { Agent, Item, Live, SystemKey, Thread } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { engineName, startEngine, type EngineEvent, type EngineSession } from './engines/index.ts';
import { db, dropItems, findAgent, findThread, getItem, putItem, readItems, readKeys, save } from './store.ts';
import { firstSentence, id, now, truncate } from './util.ts';

interface Run {
  threadId: string;
  agentId: string;
  engine: EngineSession;
  token: string;
  running: boolean;
  turnStart: number;
  /** chave da engine → id do item */
  keys: Map<string, string>;
  tools: Map<string, string>;
  approvals: Map<string, string>;
  queue: { text: string; files: string[] }[];
  lastText: string;
  turnWaiters: ((text: string) => void)[];
  idleTimer: NodeJS.Timeout | null;
  tokens: number;
  /** à espera de vaga (limite de conversas em paralelo) */
  held: boolean;
  lastPrompt: { text: string; files: string[] } | null;
  retried: boolean;
}

const held: { run: Run; text: string; files: string[] }[] = [];

const runs = new Map<string, Run>();
const SYSTEM_OF: Record<string, SystemKey> = { read: 'computer', edit: 'computer', run: 'computer', search: 'computer', web: 'computer', show: 'activity', agent: 'activity', other: 'apps' };
const tokens = new Map<string, { agentId: string; threadId: string }>();
const live = new Map<string, Live>();
const lastEnd = new Map<string, { at: number; ok: boolean }>();
let mcpBase = 'http://127.0.0.1:0';

export function setMcpBase(url: string) { mcpBase = url; }
export function resolveToken(t: string) { return tokens.get(t) || null; }

// ── Estado vivo ──────────────────────────────────────────────────────────
export function getLive(agentId: string): Live {
  let l = live.get(agentId);
  if (!l) { l = { state: 'idle', label: null, bubble: null, runningThreads: [], pending: 0, system: null }; live.set(agentId, l); }
  return l;
}
export function allLive(): Record<string, Live> {
  return Object.fromEntries(db.agents.map((a) => [a.id, getLive(a.id)]));
}

const talkUntil = new Map<string, number>();
function refreshLive(agentId: string) {
  const l = getLive(agentId);
  const mine = [...runs.values()].filter((r) => r.agentId === agentId);
  l.runningThreads = mine.filter((r) => r.running).map((r) => r.threadId);
  l.pending = mine.reduce((n, r) => n + r.approvals.size, 0);
  const end = lastEnd.get(agentId);
  const prev = l.state;
  if (l.pending > 0) l.state = 'ask';
  else if (l.runningThreads.length) l.state = (talkUntil.get(agentId) || 0) > now() ? 'talk' : 'work';
  else if (end && !end.ok) l.state = 'stalled';
  else if (end && now() - end.at < 6000) l.state = 'happy';
  else l.state = 'idle';
  if (!l.runningThreads.length && l.state !== 'stalled') l.bubble = null;
  if (!l.runningThreads.length) l.system = null;
  else if (l.pending > 0) l.system = 'approvals';
  bus.emit({ type: 'live', agentId, live: { ...l } });
  if (prev !== l.state && l.state === 'happy') setTimeout(() => refreshLive(agentId), 6200);
}

export function setLabel(agentId: string, label: string | null) {
  getLive(agentId).label = label ? truncate(label, 32) : null;
  refreshLive(agentId);
}

// ── Itens ────────────────────────────────────────────────────────────────
function emitItem(threadId: string, item: Item) {
  putItem(threadId, item);
  bus.emit({ type: 'item', threadId, item });
  const t = findThread(threadId);
  if (t) { t.updatedAt = now(); save(); }
}

type DistOmit<T> = T extends unknown ? Omit<T, 'id' | 'ts'> & { id?: string } : never;
export function addItem(threadId: string, item: DistOmit<Item>): Item {
  const full = { id: item.id || id('i_'), ts: now(), ...item } as Item;
  emitItem(threadId, full);
  return full;
}

// ── Prompt de sistema ────────────────────────────────────────────────────
function systemPrompt(agent: Agent): string {
  const team = agent.teamId ? db.teams.find((t) => t.id === agent.teamId) : null;
  const mates = db.agents.filter((a) => a.id !== agent.id).map((a) => {
    const tm = a.teamId ? db.teams.find((t) => t.id === a.teamId)?.name : null;
    return `- ${a.name}${a.central ? ' (Clipy, o agente central)' : ''}: ${a.role}${tm ? ` · equipa ${tm}` : ''}${team && team.chiefId === a.id ? ' · Chief' : ''}`;
  }).join('\n');
  const user = db.profile.name || 'o utilizador';
  const lines = [
    `És ${agent.name}, ${agent.role}, um agente da app Clipy, que trabalha para ${user} no computador dele.`,
    db.settings.aboutMe.trim() ? `Sobre ${user}: ${db.settings.aboutMe.trim()}` : '',
    agent.tagline ? `A tua personalidade: ${agent.tagline}` : '',
    team ? `Fazes parte da equipa ${team.name}${team.chiefId === agent.id ? ', da qual és o Chief: encaminhas pedidos para o colega certo' : ''}.` : '',
    `Responde na língua em que falarem contigo. Sê direto e curto; diz o que fizeste e o que precisas.`,
    '',
    'Tens ferramentas do Clipy (servidor MCP "clipy"):',
    '- clipy_show: quando produzires algo que vale a pena ver (página HTML, imagem, PDF, documento, relatório, diff) ou quiseres mostrar o ecrã, mostra-o ao utilizador. Ele vê-o no mapa, ao teu lado.',
    '- clipy_status: atualiza a etiqueta curta que aparece por baixo de ti no mapa (ex. "a testar · 48/118"). Usa-a em trabalhos longos.',
    '- clipy_ask_agent: pede trabalho a um colega pelo nome. Usa-a quando a tarefa é claramente da área de outro.',
    '- clipy_list_agents: vê a equipa.',
    agent.central ? '- clipy_propose: és o Clipy, o agente central. Quando te pedirem uma equipa ou novos agentes, propõe-nos com esta ferramenta (o utilizador aprova num cartão). Também ajudas a perceber o que correu mal noutros agentes.' : '',
    '',
    mates ? `A equipa:\n${mates}` : '',
    agent.instructions ? `\nInstruções de ${user} para ti:\n${agent.instructions}` : '',
    agent.web === false ? `\nNão uses a web: não pesquises nem abras páginas; ${user} desligou isso.` : '',
  ];
  return lines.filter((l) => l !== '').join('\n');
}

// ── Conversas ────────────────────────────────────────────────────────────
export function createThread(agentId: string, title: string, origin: Thread['origin'] = { kind: 'user' }): Thread {
  const t: Thread = { id: id('t_'), agentId, title: truncate(title.replace(/\s+/g, ' ').trim() || 'Nova conversa', 60), engineSessionId: null, createdAt: now(), updatedAt: now(), origin };
  db.threads.push(t);
  save();
  bus.emit({ type: 'thread', thread: t });
  return t;
}

function ensureRun(thread: Thread): Run {
  const existing = runs.get(thread.id);
  if (existing && existing.engine.alive) return existing;
  const agent = findAgent(thread.agentId)!;
  const token = id('k_') + id();
  tokens.set(token, { agentId: agent.id, threadId: thread.id });
  const run: Run = {
    threadId: thread.id, agentId: agent.id, token, running: false, turnStart: 0,
    keys: new Map(), tools: new Map(), approvals: new Map(), queue: [], lastText: '', turnWaiters: [], idleTimer: null, tokens: 0, held: false, lastPrompt: null, retried: false,
    engine: null as unknown as EngineSession,
  };
  if (existing) { run.queue = existing.queue; run.turnWaiters = existing.turnWaiters; }
  run.engine = startEngine(agent.engine, {
    cwd: agent.cwd, model: agent.model, effort: agent.effort, approvals: agent.approvals,
    mcpServers: agent.mcpServers || [], web: agent.web !== false,
    systemPrompt: systemPrompt(agent), resume: thread.engineSessionId,
    mcp: { url: `${mcpBase}/mcp`, token },
    env: readKeys(),
    emit: (e) => onEngine(run, e),
  });
  runs.set(thread.id, run);
  return run;
}

function onEngine(run: Run, e: EngineEvent) {
  const tid = run.threadId;
  switch (e.t) {
    case 'session': {
      const t = findThread(tid);
      if (t) { t.engineSessionId = e.sessionId; save(); bus.emit({ type: 'thread', thread: t }); }
      break;
    }
    case 'text':
    case 'thinking': {
      let itemId = run.keys.get(e.key);
      if (!itemId) { itemId = id('i_'); run.keys.set(e.key, itemId); }
      const prev = getItem(tid, itemId);
      emitItem(tid, { id: itemId, ts: prev?.ts || now(), kind: e.t, text: e.text, streaming: !e.done });
      if (e.t === 'text' && e.text.trim()) {
        run.lastText = e.text;
        const l = getLive(run.agentId);
        l.bubble = firstSentence(e.text);
        l.system = 'engine';
        talkUntil.set(run.agentId, now() + 1500);
        refreshLive(run.agentId);
      }
      break;
    }
    case 'tool': {
      const existing = run.tools.get(e.toolId);
      const itemId = existing || id('i_');
      run.tools.set(e.toolId, itemId);
      const prev = existing ? getItem(tid, itemId) : undefined;
      emitItem(tid, {
        id: itemId, ts: prev?.ts || now(), kind: 'tool', toolId: e.toolId, name: e.name, title: e.title,
        input: e.input ?? (prev?.kind === 'tool' ? prev.input : undefined), status: 'running', category: e.category, paths: e.paths,
      });
      const l = getLive(run.agentId);
      l.bubble = e.title;
      l.system = SYSTEM_OF[e.category] || 'apps';
      refreshLive(run.agentId);
      break;
    }
    case 'tool_done': {
      const itemId = run.tools.get(e.toolId);
      const prev = itemId ? getItem(tid, itemId) : undefined;
      if (prev?.kind === 'tool') emitItem(tid, { ...prev, status: e.ok ? 'ok' : 'error', output: e.output });
      break;
    }
    case 'permission': {
      // o que já permitiste "sempre" passa sem perguntar (e vê-se na conversa)
      if (findAgent(run.agentId)?.alwaysAllow?.includes(e.tool)) {
        addItem(tid, { kind: 'approval', reqId: e.reqId, tool: e.tool, title: e.title, detail: e.detail, status: 'allowed', always: true });
        run.engine.answer(e.reqId, 'allow');
        break;
      }
      const item = addItem(tid, { kind: 'approval', reqId: e.reqId, tool: e.tool, title: e.title, detail: e.detail, status: 'pending' });
      run.approvals.set(e.reqId, item.id);
      refreshLive(run.agentId);
      break;
    }
    case 'usage': {
      getLive(run.agentId).context = { used: e.used, size: e.size, costUsd: e.costUsd };
      run.tokens = e.used;
      refreshLive(run.agentId);
      break;
    }
    case 'error': {
      const agent = findAgent(run.agentId);
      if (e.auth && agent) {
        addItem(tid, { kind: 'notice', tone: 'auth', text: `${engineName(agent.engine)} não tem sessão iniciada neste computador. ${agent.engine === 'claude' ? 'Abre um terminal, corre `claude` e escreve `/login`.' : 'Abre um terminal e corre `opencode auth login`.'} Depois volta a enviar a mensagem.` });
      } else addItem(tid, { kind: 'notice', tone: 'error', text: e.message });
      break;
    }
    case 'turn_end': {
      for (const [, itemId] of run.approvals) {
        const it = getItem(tid, itemId);
        if (it?.kind === 'approval' && it.status === 'pending') emitItem(tid, { ...it, status: 'expired' });
        else if (it?.kind === 'question' && it.status === 'pending') emitItem(tid, { ...it, status: 'expired' });
      }
      run.approvals.clear();
      for (const [, itemId] of run.tools) {
        const it = getItem(tid, itemId);
        if (it?.kind === 'tool' && it.status === 'running') emitItem(tid, { ...it, status: e.error ? 'error' : 'ok' });
      }
      run.keys.clear(); run.tools.clear();
      if (e.error && !/interrupt|cancel/i.test(e.stop)) {
        const known = readItems(tid).some((i) => i.kind === 'notice' && i.ts > run.turnStart);
        if (!known) addItem(tid, { kind: 'notice', tone: 'error', text: truncate(e.error, 600) });
      }
      addItem(tid, { kind: 'turn', durationMs: now() - run.turnStart, costUsd: e.costUsd, tokens: run.tokens || undefined, stop: e.stop });
      run.tokens = 0;
      run.running = false;
      const ok = !e.error || /interrupt|cancel/i.test(e.stop);
      lastEnd.set(run.agentId, { at: now(), ok });
      const waiters = run.turnWaiters.splice(0);
      for (const w of waiters) w(e.error && !ok ? `Erro: ${e.error}` : run.lastText);
      refreshLive(run.agentId);
      const transient = !!e.error && !ok && !/auth|login|credit|quota|permission|not installed|ENOENT/i.test(e.error);
      if (transient && db.settings.autoRetry && !run.retried && run.lastPrompt) {
        run.retried = true;
        const again = run.lastPrompt;
        addItem(tid, { kind: 'notice', tone: 'info', text: 'Algo falhou. A tentar outra vez…' });
        run.running = true;
        setTimeout(() => startTurn(run, again.text, again.files), 3000);
        break;
      }
      run.retried = false;
      const next = run.queue.shift();
      if (next) startTurn(run, next.text, next.files);
      else scheduleIdle(run);
      drainHeld();
      break;
    }
    case 'exit': {
      if (runs.get(tid) === run && !run.running) runs.delete(tid);
      refreshLive(run.agentId);
      break;
    }
  }
}

function scheduleIdle(run: Run) {
  if (run.idleTimer) clearTimeout(run.idleTimer);
  // processos parados libertam memória; a sessão retoma-se com --resume / session/load
  run.idleTimer = setTimeout(() => {
    if (!run.running) { run.engine.close(); runs.delete(run.threadId); tokens.delete(run.token); }
  }, 15 * 60_000);
}

function startTurn(run: Run, text: string, files: string[]) {
  if (run.idleTimer) clearTimeout(run.idleTimer);
  run.running = true;
  run.held = false;
  run.lastPrompt = { text, files };
  run.turnStart = now();
  run.lastText = '';
  lastEnd.delete(run.agentId);
  const t = findThread(run.threadId);
  getLive(run.agentId).system = t?.origin?.kind === 'routine' ? 'routines' : 'engine';
  refreshLive(run.agentId);
  run.engine.send(text, files);
}

const activeRuns = () => [...runs.values()].filter((r) => r.running && !r.held).length;

function drainHeld() {
  while (held.length && activeRuns() < db.settings.parallelThreads) {
    const h = held.shift()!;
    if (getLive(h.run.agentId).label === 'na fila') getLive(h.run.agentId).label = null;
    startTurn(h.run, h.text, h.files);
  }
}

/** Arquiva conversas antigas (definição "arquivar depois de N dias"). */
export function sweepArchive() {
  const days = db.settings.archiveAfterDays;
  if (!days) return;
  const limit = now() - days * 86_400_000;
  let n = 0;
  for (const t of db.threads) if (!t.archived && t.updatedAt < limit && !runs.get(t.id)?.running) { t.archived = true; n++; bus.emit({ type: 'thread', thread: t }); }
  if (n) save();
}

export interface SendOpts { threadId?: string | null; files?: string[]; from?: string; origin?: Thread['origin']; voice?: boolean }

/** Numa chamada de voz o agente responde como quem fala: curto, sem formatação. A transcrição guarda só o que foi dito. */
const VOICE_HINT = [
  '(Chamada de voz: responde como se estivesses a falar: frases curtas e naturais, sem markdown, listas, tabelas, código nem emojis,',
  'no máximo três frases, a menos que te peçam mais. Se precisares de fazer trabalho, diz numa frase o que vais fazer e faz.)',
].join(' ') + '\n\n';

/** Envia uma mensagem a um agente. Cria uma conversa nova se não houver. */
export function send(agentId: string, text: string, o: SendOpts = {}): Thread {
  const agent = findAgent(agentId);
  if (!agent) throw new Error('agente desconhecido');
  let thread = o.threadId ? findThread(o.threadId) : undefined;
  if (!thread) thread = createThread(agentId, text, o.origin);
  addItem(thread.id, { kind: 'user', text, from: o.from, files: o.files?.length ? o.files : undefined });
  const run = ensureRun(thread);
  const prompt = o.voice ? VOICE_HINT + text : text;
  if (run.running) run.queue.push({ text: prompt, files: o.files || [] });
  else if (activeRuns() >= db.settings.parallelThreads) {
    // vaga cheia: espera a sua vez (e o agente já aparece a trabalhar)
    run.running = true;
    run.held = true;
    held.push({ run, text: prompt, files: o.files || [] });
    getLive(run.agentId).label = 'na fila';
    refreshLive(run.agentId);
  } else startTurn(run, prompt, o.files || []);
  return thread;
}

/** Espera pelo fim do turno atual de uma conversa e devolve a última resposta. */
export function waitTurn(threadId: string, timeoutMs = 20 * 60_000): Promise<string> {
  const run = runs.get(threadId);
  if (!run || !run.running) return Promise.resolve(run?.lastText || '');
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve('(ainda a trabalhar — a resposta vai aparecer na conversa dele)'), timeoutMs);
    run.turnWaiters.push((s) => { clearTimeout(t); resolve(s); });
  });
}

export function stop(threadId: string) {
  const run = runs.get(threadId);
  if (!run) return;
  run.queue = [];
  run.engine.interrupt();
}

const customAsk = new Map<string, (ok: boolean) => void>();

/** Pede-te uma aprovação por iniciativa do Clipy (não da engine); resolve com a tua decisão. */
export function askUser(threadId: string, title: string, detail: string): Promise<boolean> {
  const run = runs.get(threadId);
  const reqId = id('ask_');
  const item = addItem(threadId, { kind: 'approval', reqId, tool: 'clipy_ask_agent', title, detail, status: 'pending' });
  if (run) { run.approvals.set(reqId, item.id); refreshLive(run.agentId); }
  return new Promise((ok) => customAsk.set(reqId, ok));
}

const customQuestion = new Map<string, (a: string) => void>();

/** O agente pergunta-te algo com opções; resolve com a opção que escolheres (ou texto livre). */
export function askQuestion(threadId: string, title: string, options: string[]): Promise<string> {
  const run = runs.get(threadId);
  const reqId = id('q_');
  const item = addItem(threadId, { kind: 'question', reqId, title, options, status: 'pending' });
  if (run) { run.approvals.set(reqId, item.id); refreshLive(run.agentId); }
  return new Promise((ok) => customQuestion.set(reqId, ok));
}

export function answerQuestion(threadId: string, itemId: string, answerText: string) {
  const run = runs.get(threadId);
  const item = getItem(threadId, itemId);
  if (!item || item.kind !== 'question' || item.status !== 'pending') return;
  emitItem(threadId, { ...item, status: 'answered', answer: answerText.slice(0, 400) });
  const cb = customQuestion.get(item.reqId);
  customQuestion.delete(item.reqId);
  if (run) { run.approvals.delete(item.reqId); refreshLive(run.agentId); }
  cb?.(answerText);
}

/** Tudo o que está à espera de ti (aprovações e perguntas), para o telemóvel e a caixa de entrada. */
export function pendingItems(): { threadId: string; agentId: string; item: Item }[] {
  const out: { threadId: string; agentId: string; item: Item }[] = [];
  for (const run of runs.values()) {
    for (const itemId of run.approvals.values()) {
      const it = getItem(run.threadId, itemId);
      if (it && ((it.kind === 'approval' && it.status === 'pending') || (it.kind === 'question' && it.status === 'pending'))) out.push({ threadId: run.threadId, agentId: run.agentId, item: it });
    }
  }
  return out;
}

export function answer(threadId: string, itemId: string, decision: 'allow' | 'deny' | 'always') {
  const run = runs.get(threadId);
  const item = getItem(threadId, itemId);
  if (!item || item.kind !== 'approval' || item.status !== 'pending') return;
  emitItem(threadId, { ...item, status: decision === 'deny' ? 'denied' : 'allowed', always: decision === 'always' });
  // "sempre": guarda a ferramenta na lista do agente (revogável na ficha de aprovações)
  if (decision === 'always' && run) {
    const a = findAgent(run.agentId);
    if (a && !(a.alwaysAllow || []).includes(item.tool)) { a.alwaysAllow = [...(a.alwaysAllow || []), item.tool]; save(); bus.emit({ type: 'agent', agent: a }); }
  }
  const custom = customAsk.get(item.reqId);
  if (custom) {
    customAsk.delete(item.reqId);
    if (run) { run.approvals.delete(item.reqId); refreshLive(run.agentId); }
    custom(decision !== 'deny');
    return;
  }
  if (run) {
    run.approvals.delete(item.reqId);
    run.engine.answer(item.reqId, decision);
    refreshLive(run.agentId);
  }
}

/** Fecha as sessões de um agente (ex.: mudou de engine ou modelo). */
export function resetAgent(agentId: string) {
  for (const [tid, run] of runs) {
    if (run.agentId === agentId && !run.running) { run.engine.close(); runs.delete(tid); tokens.delete(run.token); }
  }
}

export function shutdown() {
  for (const run of runs.values()) run.engine.close();
  runs.clear();
}

/** Apaga uma conversa parada: a sessão da engine, a transcrição e a entrada. */
export function deleteThread(threadId: string): boolean {
  const run = runs.get(threadId);
  if (run?.running) return false;
  if (run) { run.engine.close(); runs.delete(threadId); tokens.delete(run.token); }
  const i = db.threads.findIndex((t) => t.id === threadId);
  if (i >= 0) db.threads.splice(i, 1);
  dropItems(threadId);
  save();
  return true;
}

export function isRunning(threadId: string) { return !!runs.get(threadId)?.running; }
