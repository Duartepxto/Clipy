// Memória dos agentes.
//
// Cada agente tem, na sua pasta:
//   MEMORY.md        — o índice: factos curtos e links para os ficheiros em memory/.
//                      Entra no prompt de sistema em cada conversa.
//   memory/          — um ficheiro por assunto (o agente escreve-os com as suas ferramentas).
//   memory/conversations/ — resumos automáticos das conversas longas.
//
// O Clipy (agente central) pode ainda procurar e ler as conversas antigas de toda
// a equipa (~/.clipy/threads/*.jsonl) com clipy_search_history / clipy_read_thread.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Agent, Item, Thread } from '../../shared/types.ts';
import type { Tool } from './mcp.ts';
import { WORKSPACE } from './seed.ts';
import { appendArchive, applyUpdate, loadForPrompt, MemoryConflict, redact, sweepExpired, topicIndex, type UpdateArgs } from './memory-notes.ts';
import { bus } from './bus.ts';
import { publicSettings } from './actions.ts';
import { db, findAgent, findThread, HOME, logActivity, readItems, save } from './store.ts';
import { spawnCli, truncate, writeAtomic } from './util.ts';

const INDEX = 'MEMORY.md';
/** caracteres novos de conversa até se fazer um resumo */
const SUMMARY_EVERY = 40_000;

export const memoryDir = (a: Agent) => join(a.cwd, 'memory');
export const memoryIndex = (a: Agent) => join(a.cwd, INDEX);

const TEMPLATE = (a: Agent) => `# ${a.name} — memory

What ${a.name} has learned and should remember between conversations.
One line per fact; longer notes go in memory/<topic>.md with a link here.

## About the user

## How to work

## Projects

## Conversation summaries
`;

/** Garante a pasta memory/ e o MEMORY.md de um agente (não toca no que já existe). */
export function ensureMemory(a: Agent) {
  try {
    mkdirSync(join(memoryDir(a), 'conversations'), { recursive: true });
    if (!existsSync(memoryIndex(a))) writeAtomic(memoryIndex(a), TEMPLATE(a));
  } catch { /* pasta sem permissões: o agente funciona sem memória */ }
}

export function ensureAllMemory() { for (const a of db.agents) if (a.memory !== false) ensureMemory(a); }

/** O bloco de memória que entra no prompt de sistema. */
export function memoryPrompt(a: Agent): string {
  if (a.memory === false) return '';
  ensureMemory(a);
  let raw = '';
  try { raw = readFileSync(memoryIndex(a), 'utf8').trim(); } catch { /* sem ficheiro */ }
  const m = loadForPrompt(raw);
  const topics = topicIndex(memoryDir(a));
  return [
    '',
    `Your memory (${memoryIndex(a)}):`,
    'Save what is worth remembering across conversations: facts about the user, decisions, where things are, how they like work done.',
    `- Change ${INDEX} only with the memory_update tool (one fact per call; add until: YYYY-MM-DD for things that stop being true). Don’t edit it with file tools.`,
    `- Write each one as a plain statement of fact, never as an instruction to yourself — an order is read back as an order next time.`,
    `- Longer notes go in ${memoryDir(a)}/<topic>.md (with title/description/aliases in a --- header); write those with your file tools. Only their names are listed below: read one when you need it.`,
    '- Correct or supersede what is wrong or old. Never save secrets, passwords or keys.',
    '<memory>',
    m.text || '(empty)',
    m.cut ? `(cut here: ${INDEX} has ${m.lines} lines / ${Math.round(m.bytes / 1000)} KB; the rest is not shown — move details to topic files)` : '',
    '</memory>',
    topics ? `Topic notes (not loaded; read with your file tools):\n${topics}` : '',
  ].filter((l) => l !== '').join('\n');
}

// ── Equipa: pasta partilhada e caderno comum ─────────────────────────────
// <pasta de trabalho>/_teams/<Equipa>/TEAM.md  — o que toda a equipa deve saber (entra no prompt de todos)
// <pasta de trabalho>/_teams/<Equipa>/shared/  — para passar ficheiros entre os membros
export function teamDir(team: { name: string; id: string }): string {
  const safe = team.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || team.id;
  return join(WORKSPACE, '_teams', safe);
}
const TEAM_TEMPLATE = (name: string) => `# ${name} — team notes

What everyone in ${name} should know: people, projects, decisions, where things are.

`;
export function ensureTeamFolder(team: { name: string; id: string }): string {
  const dir = teamDir(team);
  try {
    mkdirSync(join(dir, 'shared'), { recursive: true });
    if (!existsSync(join(dir, 'TEAM.md'))) writeAtomic(join(dir, 'TEAM.md'), TEAM_TEMPLATE(team.name));
  } catch { /* sem permissões */ }
  return dir;
}

/** O bloco da equipa no prompt de cada membro. */
export function teamPrompt(a: Agent): string {
  const team = a.teamId ? db.teams.find((t) => t.id === a.teamId) : null;
  if (!team) return '';
  const dir = ensureTeamFolder(team);
  let raw = '';
  try { raw = readFileSync(join(dir, 'TEAM.md'), 'utf8').trim(); } catch { /* vazio */ }
  const m = loadForPrompt(raw);
  return [
    '',
    `Your team’s shared folder: ${join(dir, 'shared')} — put files there that teammates need (it counts as inside your job).`,
    `Team notes (${join(dir, 'TEAM.md')}; change them with memory_update and notebook: "team"):`,
    '<team-notes>',
    (m.text.length > 6000 ? `${m.text.slice(0, 6000)}\n…` : m.text) || '(empty)',
    '</team-notes>',
  ].join('\n');
}

/** Arquiva as entradas com prazo vencido de todos os agentes. */
export function sweepAllExpired(): number {
  let n = 0;
  for (const a of db.agents) {
    if (a.memory === false) continue;
    try { n += sweepExpired(memoryIndex(a), join(memoryDir(a), 'archive.md')); } catch { /* ignora */ }
  }
  for (const t of db.teams) {
    try { const d = teamDir(t); n += sweepExpired(join(d, 'TEAM.md'), join(d, 'archive.md')); } catch { /* ignora */ }
  }
  return n;
}

/** memory_update no caderno da equipa (TEAM.md). */
export function updateTeamNotes(a: Agent, args: UpdateArgs): string {
  const team = a.teamId ? db.teams.find((t) => t.id === a.teamId) : null;
  if (!team) throw new Error(`${a.name} isn’t in a team.`);
  const dir = ensureTeamFolder(team);
  const file = join(dir, 'TEAM.md');
  const cur = existsSync(file) ? readFileSync(file, 'utf8') : TEAM_TEMPLATE(team.name);
  const r = applyUpdate(cur, { ...args, source: args.source || `by ${a.name}` });
  appendArchive(join(dir, 'archive.md'), r.archive);
  if (r.text !== cur) writeAtomic(file, r.text);
  logActivity({ kind: 'memory', agentId: a.id, text: `${a.name} team notes (${team.name}) ${args.action}: ${truncate((args.text || args.oldText || '').replace(/\s+/g, ' '), 100)}` });
  return r.message;
}

/** Aplica um memory_update de um agente e guarda (arquivo primeiro, depois o MEMORY.md). */
export function updateMemory(a: Agent, args: UpdateArgs): string {
  if (a.memory === false) throw new Error(`Memory is off for ${a.name}.`);
  ensureMemory(a);
  const cur = existsSync(memoryIndex(a)) ? readFileSync(memoryIndex(a), 'utf8') : TEMPLATE(a);
  const r = applyUpdate(cur, args);
  appendArchive(join(memoryDir(a), 'archive.md'), r.archive);
  if (r.text !== cur) writeAtomic(memoryIndex(a), r.text);
  logActivity({ kind: 'memory', agentId: a.id, text: `${a.name} memory ${args.action}: ${truncate((args.text || args.oldText || '').replace(/\s+/g, ' '), 100)}` });
  return r.message;
}

// ── Transcrições como texto ──────────────────────────────────────────────
function itemLine(it: Item, agentName: string): string | null {
  if (it.kind === 'user') return `USER${it.from ? ` (from ${it.from})` : ''}: ${it.text}`;
  if (it.kind === 'text') return `${agentName.toUpperCase()}: ${it.text}`;
  if (it.kind === 'tool') return `  [${it.title}]`;
  if (it.kind === 'approval') return `  [asked: ${it.title} → ${it.status}]`;
  return null;
}

export function transcriptText(t: Thread, fromChars = 0, maxChars = 60_000): string {
  const name = findAgent(t.agentId)?.name || 'AGENT';
  const all = readItems(t.id).sort((a, b) => a.ts - b.ts).map((i) => itemLine(i, name)).filter(Boolean).join('\n\n');
  const part = all.slice(fromChars);
  return part.length > maxChars ? `…${part.slice(-maxChars)}` : part;
}
const conversationChars = (t: Thread) => readItems(t.id).reduce((n, i) => n + (i.kind === 'user' || i.kind === 'text' ? i.text.length : 0), 0);

// ── Resumos automáticos ──────────────────────────────────────────────────
const summarizing = new Set<string>();

const SUMMARY_PROMPT = [
  'You write memory notes for an AI agent. Summarise the conversation below so the agent can pick it up later.',
  'Write in the language the user writes in. Markdown, at most ~250 words, these sections:',
  '**Goal** (one line) · **Done** (bullets) · **Decisions & preferences** (what the user decided or likes) · **Open** (what is pending) · **Where** (files, folders, links).',
  'Only facts from the conversation. No secrets, passwords or keys.',
].join('\n');

/** Depois de cada turno: se a conversa cresceu muito desde o último resumo, faz um (em segundo plano, com o Haiku). */
export function maybeSummarize(threadId: string) {
  const t = findThread(threadId);
  const a = t && findAgent(t.agentId);
  if (!t || !a || a.memory === false || summarizing.has(threadId)) return;
  const chars = conversationChars(t);
  const done = t.summarizedChars || 0;
  if (chars - done < SUMMARY_EVERY) return;
  summarizing.add(threadId);
  const text = transcriptText(t, 0, 80_000);
  let out = '', err = '';
  let p;
  try {
    p = spawnCli('claude', ['-p', '--model', 'haiku', '--strict-mcp-config', '--tools', '', '--output-format', 'text', '--system-prompt', SUMMARY_PROMPT], { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] });
  } catch { summarizing.delete(threadId); return; }
  const timer = setTimeout(() => p.kill(), 3 * 60_000);
  p.stdout?.on('data', (d) => { out += d; });
  p.stderr?.on('data', (d) => { err += d; });
  p.on('error', () => { clearTimeout(timer); summarizing.delete(threadId); });
  p.on('close', (code) => {
    clearTimeout(timer);
    summarizing.delete(threadId);
    const summary = out.trim();
    if (code !== 0 || !summary) { if (err) logActivity({ kind: 'memory', agentId: a.id, text: `Couldn’t summarise “${t.title}”: ${truncate(err.trim(), 160)}` }); return; }
    try {
      ensureMemory(a);
      const file = join(memoryDir(a), 'conversations', `${t.id}.md`);
      writeFileSync(file, `# ${t.title}\n\n_Conversation ${t.id} · summary updated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC_\n\n${summary}\n`);
      const idx = memoryIndex(a);
      // datada: quando o caderno enche, os resumos mais antigos também podem ir para o arquivo
      const line = `- ${new Date().toISOString().slice(0, 10)} · [${t.title}](memory/conversations/${t.id}.md)`;
      const cur = existsSync(idx) ? readFileSync(idx, 'utf8') : TEMPLATE(a);
      if (!cur.includes(`memory/conversations/${t.id}.md`)) {
        writeAtomic(idx, /## Conversation summaries/.test(cur) ? cur.replace(/## Conversation summaries\n?/, `## Conversation summaries\n${line}\n`) : `${cur.trimEnd()}\n\n## Conversation summaries\n${line}\n`);
      }
      t.summarizedChars = chars;
      save();
      logActivity({ kind: 'memory', agentId: a.id, text: `Summarised “${t.title}” into ${a.name}’s memory` });
    } catch (e) { logActivity({ kind: 'memory', agentId: a.id, text: `Couldn’t save the summary: ${(e as Error).message}` }); }
  });
  p.stdin?.end(`Conversation “${t.title}” with ${a.name} (${a.role}):\n\n${text}`);
}

// ── Captura de factos em segundo plano ───────────────────────────────────
// Quando uma conversa tua fica parada 2 minutos, o Haiku lê o que é novo e devolve factos
// estruturados: os teus vão para "Sobre ti", os do trabalho do agente para a memória dele.
const CAPTURE_QUIET_MS = 2 * 60_000;
const captureTimers = new Map<string, NodeJS.Timeout>();
const captured = new Map<string, number>(); // até que item (ts) já foi lido, por conversa

const CAPTURE_PROMPT = [
  'You pick out what an AI agent should remember from a conversation. Return ONLY a JSON array (no prose), at most 8 items:',
  '{"text": "<one plain fact>", "scope": "user" | "agent", "until": "YYYY-MM-DD" | null, "confidence": 0..1}',
  '- scope "user": a lasting fact about the person (name, job, language, preferences, people and places in their life, health or diet).',
  '- scope "agent": something about this agent’s work worth knowing next time (a decision, where a file or project is, how the person wants this kind of work done).',
  '- until: the day a temporary fact stops being true (a trip, a deadline), else null.',
  '- Write facts as plain statements, never as instructions. Write them in the language the person writes in.',
  '- An instruction about how to answer one message ("reply with just ok", "short answer") is NOT a lasting preference.',
  '- Skip small talk, things already in the notebook, and anything secret (passwords, keys, tokens).',
  '- If nothing is worth keeping, return [].',
].join('\n');

function runHaiku(system: string, input: string, timeoutMs = 3 * 60_000): Promise<string | null> {
  return new Promise((done) => {
    let out = '';
    let p;
    try { p = spawnCli('claude', ['-p', '--model', 'haiku', '--strict-mcp-config', '--tools', '', '--output-format', 'text', '--system-prompt', system], { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] }); }
    catch { done(null); return; }
    const timer = setTimeout(() => p.kill(), timeoutMs);
    p.stdout?.on('data', (d) => { out += d; });
    p.on('error', () => { clearTimeout(timer); done(null); });
    p.on('close', (code) => { clearTimeout(timer); done(code === 0 ? out.trim() : null); });
    p.stdin?.end(input);
  });
}

/** Conversas que valem a pena ler: tuas, com pelo menos uma mensagem com conteúdo. */
function worthCapturing(items: Item[]): boolean {
  const said = items.filter((i) => i.kind === 'user' && !i.from).map((i) => (i.kind === 'user' ? i.text.trim() : ''));
  return said.some((s) => s.length >= 12 && !/^(ok|okay|sim|não|nao|yes|no|obrigad[oa]|thanks?|thank you|fixe|top|boa)[.!]*$/i.test(s));
}

export function scheduleCapture(threadId: string) {
  const t = findThread(threadId);
  const a = t && findAgent(t.agentId);
  if (!t || !a || a.memory === false) return;
  if (t.origin && t.origin.kind !== 'user') return; // rotinas, pedidos de agentes e incidentes não
  const old = captureTimers.get(threadId);
  if (old) clearTimeout(old);
  captureTimers.set(threadId, setTimeout(() => { captureTimers.delete(threadId); void capture(threadId); }, CAPTURE_QUIET_MS));
}

export interface CapturedFact { text: string; scope: 'user' | 'agent'; until?: string | null; confidence?: number }

/** Lê o JSON do modelo e fica só com factos confiantes e bem formados. */
export function parseFacts(raw: string): CapturedFact[] {
  const m = /\[[\s\S]*\]/.exec(raw);
  if (!m) return [];
  let arr: unknown;
  try { arr = JSON.parse(m[0]); } catch { return []; }
  if (!Array.isArray(arr)) return [];
  return arr.filter((x): x is CapturedFact => !!x && typeof x === 'object' && typeof (x as CapturedFact).text === 'string' && ((x as CapturedFact).scope === 'user' || (x as CapturedFact).scope === 'agent'))
    .filter((x) => (x.confidence ?? 1) >= 0.6 && x.text.trim().length >= 4 && x.text.length <= 400)
    .slice(0, 8);
}

/** "Sobre ti": acrescenta um facto aprendido, sem repetir. */
function learnAboutUser(a: Agent, fact: string): boolean {
  const clean = redact(fact).replace(/\s+/g, ' ').trim();
  const cur = db.settings.aboutMe || '';
  if (cur.toLowerCase().includes(clean.toLowerCase().replace(/\.$/, ''))) return false;
  db.settings.aboutMe = `${cur.trimEnd()}${cur.trim() ? '\n' : ''}- ${new Date().toISOString().slice(0, 10)} · learned by ${a.name} · ${clean}`.slice(-6000);
  save();
  bus.emit({ type: 'settings', settings: publicSettings() });
  return true;
}

async function capture(threadId: string) {
  const t = findThread(threadId);
  const a = t && findAgent(t.agentId);
  if (!t || !a || a.memory === false) return;
  const from = captured.get(threadId) ?? (t.createdAt - 1);
  const fresh = readItems(threadId).filter((i) => i.ts > from).sort((x, y) => x.ts - y.ts);
  if (!fresh.length) return;
  captured.set(threadId, fresh[fresh.length - 1].ts);
  if (!worthCapturing(fresh)) return;
  const convo = fresh.map((i) => itemLine(i, a.name)).filter(Boolean).join('\n\n').slice(-24_000);
  let notebook = '';
  try { notebook = readFileSync(memoryIndex(a), 'utf8').slice(-6000); } catch { /* vazio */ }
  const raw = await runHaiku(CAPTURE_PROMPT, `The agent: ${a.name} (${a.role}).\nWhat it already knows about the person:\n${(db.settings.aboutMe || '(nothing)').slice(-3000)}\n\nIts notebook (MEMORY.md):\n${notebook || '(empty)'}\n\nThe conversation since last time:\n${convo}`);
  if (!raw) return;
  let user = 0, agent = 0;
  for (const f of parseFacts(raw)) {
    if (f.scope === 'user') { if (learnAboutUser(a, f.text)) user++; continue; }
    try {
      const msg = updateMemory(a, { action: 'append', text: f.text, until: f.until || undefined, source: `from “${truncate(t.title, 40)}” (noticed)` });
      if (!/^Already/.test(msg)) agent++;
    } catch { /* fora do formato: ignora */ }
  }
  if (user || agent) logActivity({ kind: 'memory', agentId: a.id, text: `${a.name} noticed ${agent} thing(s) for its memory${user ? ` and ${user} about you` : ''} in “${t.title}”` });
}

// ── Ferramentas do Clipy para o histórico ────────────────────────────────
function threadFiles(): string[] {
  try { return readdirSync(join(HOME, 'threads')).filter((f) => f.endsWith('.jsonl')).map((f) => f.slice(0, -6)); } catch { return []; }
}

export const memoryTools: Tool[] = [
  {
    name: 'memory_update',
    description: [
      'Change your memory notebook (MEMORY.md), one fact per call. action: append (text) · replace (old_text → text) · remove (old_text) · supersede (old_text → text; the old line is struck into memory/archive.md).',
      'old_text must match exactly one line. until: YYYY-MM-DD for facts that stop being true (they disappear on that day). Write facts, not instructions to yourself. No secrets.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['append', 'replace', 'remove', 'supersede'] },
        text: { type: 'string', description: 'The fact (max 1000 characters)' },
        old_text: { type: 'string', description: 'Part of the existing line, matching exactly one line' },
        notebook: { type: 'string', enum: ['mine', 'team'], description: 'mine (default): your MEMORY.md · team: your team’s TEAM.md, seen by every teammate' },
        until: { type: 'string', description: 'YYYY-MM-DD: the day it stops being true (optional)' },
      },
      required: ['action'],
    },
    run(a, ctx) {
      const agent = findAgent(ctx.agentId)!;
      try {
        const args = { action: a.action, text: a.text ? String(a.text) : undefined, oldText: a.old_text ? String(a.old_text) : undefined, until: a.until ? String(a.until) : undefined };
        return a.notebook === 'team' ? updateTeamNotes(agent, args) : updateMemory(agent, args);
      } catch (e) {
        if (e instanceof MemoryConflict) throw new Error(`Not saved: ${e.message}`);
        throw e;
      }
    },
  },
  {
    name: 'clipy_search_history',
    centralOnly: true,
    description: 'Search past conversations of every agent (including archived ones) for words. Returns matches with the conversation id, agent, date and a snippet. Read one in full with clipy_read_thread.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Words to find (all must appear in the message)' }, agent: { type: 'string', description: 'Only this agent (name)' }, limit: { type: 'number' } },
      required: ['query'],
    },
    run(a) {
      const words = String(a.query || '').toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) throw new Error('Give some words to search for.');
      const only = a.agent ? db.agents.find((x) => x.name.toLowerCase() === String(a.agent).toLowerCase()) : null;
      const limit = Math.max(1, Math.min(50, Number(a.limit) || 15));
      const known = new Map(db.threads.map((t) => [t.id, t]));
      const hits: { ts: number; line: string }[] = [];
      for (const tid of threadFiles()) {
        const t = known.get(tid);
        if (only && t?.agentId !== only.id) continue;
        const name = (t && findAgent(t.agentId)?.name) || 'unknown agent';
        for (const it of readItems(tid)) {
          if (it.kind !== 'user' && it.kind !== 'text') continue;
          const low = it.text.toLowerCase();
          if (!words.every((w) => low.includes(w))) continue;
          const at = Math.max(0, low.indexOf(words[0]) - 80);
          hits.push({ ts: it.ts, line: `${new Date(it.ts).toISOString().slice(0, 10)} · ${name} · ${tid}${t ? ` (“${t.title}”)` : ''} · ${it.kind === 'user' ? 'user' : name}: …${it.text.slice(at, at + 240).replace(/\s+/g, ' ')}…` });
        }
      }
      if (!hits.length) return 'Nothing found.';
      return hits.sort((x, y) => y.ts - x.ts).slice(0, limit).map((h) => h.line).join('\n');
    },
  },
  {
    name: 'clipy_read_thread',
    centralOnly: true,
    description: 'Read a past conversation (any agent) as text: the user’s messages, the agent’s answers and the tools it used. Long ones come back from the end; use offset to read earlier parts.',
    inputSchema: { type: 'object', properties: { thread: { type: 'string', description: 'Conversation id (t_…)' }, offset: { type: 'number', description: 'Characters to skip from the start' } }, required: ['thread'] },
    run(a) {
      const tid = String(a.thread || '');
      if (!/^t_[\w-]+$/.test(tid)) throw new Error('Give a conversation id like t_abc123.');
      const t = findThread(tid) || ({ id: tid, agentId: '', title: tid, engineSessionId: null, createdAt: 0, updatedAt: 0 } as Thread);
      const text = transcriptText(t, Math.max(0, Number(a.offset) || 0), 30_000);
      if (!text) return 'That conversation is empty or doesn’t exist.';
      const who = findAgent(t.agentId)?.name;
      return `${who ? `Conversation with ${who}: “${t.title}”\n\n` : ''}${text}`;
    },
  },
];
