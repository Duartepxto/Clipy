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
import { db, findAgent, findThread, HOME, logActivity, readItems, save } from './store.ts';
import { spawnCli, truncate, writeAtomic } from './util.ts';

const INDEX = 'MEMORY.md';
const MAX_IN_PROMPT = 8000;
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
  let text = '';
  try { text = readFileSync(memoryIndex(a), 'utf8').trim(); } catch { /* sem ficheiro */ }
  if (text.length > MAX_IN_PROMPT) text = `${text.slice(0, MAX_IN_PROMPT)}\n… (cut: keep ${INDEX} short and move details to memory/)`;
  return [
    '',
    `Your memory (${memoryIndex(a)}):`,
    'Save what is worth remembering across conversations (facts about the user, decisions, where things are, how they like work done).',
    `Keep ${INDEX} short — one line per fact — and put longer notes in ${memoryDir(a)}/<topic>.md linked from it. Fix or remove what is wrong or old.`,
    'Don’t save secrets, passwords or keys.',
    '<memory>',
    text || '(empty)',
    '</memory>',
  ].join('\n');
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
      const line = `- [${t.title}](memory/conversations/${t.id}.md)`;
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

// ── Ferramentas do Clipy para o histórico ────────────────────────────────
function threadFiles(): string[] {
  try { return readdirSync(join(HOME, 'threads')).filter((f) => f.endsWith('.jsonl')).map((f) => f.slice(0, -6)); } catch { return []; }
}

export const memoryTools: Tool[] = [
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
