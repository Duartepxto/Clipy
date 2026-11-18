// Regras do caderno de memória de cada agente (MEMORY.md), ao estilo do Orbit
// (docs/ORBIT-ANALISE.md §1):
//   - cada entrada é um facto datado: `- 2026-11-18 · facto · until 2026-12-01` (o prazo é opcional);
//   - um facto com prazo vencido deixa de entrar no prompt e vai para o arquivo;
//   - limite de 200 linhas / 24 KB: o que não cabe vai para memory/archive.md (primeiro o riscado,
//     depois o vencido, depois o mais antigo) — nunca as linhas escritas à mão sem data nem as de saúde;
//   - os agentes escrevem com memory_update (append / replace / remove / supersede): o texto antigo
//     tem de aparecer exatamente uma vez, e "supersede" risca a linha antiga para o arquivo;
//   - segredos nunca ficam escritos.
import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { writeAtomic } from './util.ts';

export const MAX_LINES = 200;
export const MAX_BYTES = 24_000;
export const ENTRY_MAX = 1000;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toISOString().slice(0, 10);

/** Saúde, alergias, dieta: nunca saem para dar espaço. */
export const ALWAYS_CORE = /\b(alerg|allerg|celiac|celíac|diabet|asthma|asma|epilep|vegan|vegetarian|vegetarian|halal|kosher|medica|medicat|health|saúde|doen[cç]a|gluten|glúten|lactose|pregnan|grávid)/i;

export interface Entry { line: string; date: string | null; text: string; until: string | null; struck: boolean }

/** Lê uma linha de entrada (`- data · texto · until data`). Linhas sem data são "escritas à mão". */
export function parseEntry(line: string): Entry | null {
  const m = /^\s*[-*]\s+(.*)$/.exec(line);
  if (!m) return null;
  let body = m[1].trim();
  const struck = /^~~.*~~/.test(body);
  const parts = body.replace(/^~~|~~(?=\s*(·|$))/g, '').split(/\s+·\s+/);
  const date = DATE.test(parts[0]) ? parts.shift()! : null;
  // a origem ("from “chat” (noticed)", "learned by X") não faz parte do facto
  while (parts.length > 1 && /^(from\s|learned by\s|about\s|\(noticed\)$)/i.test(parts[0])) parts.shift();
  const last = parts[parts.length - 1] || '';
  const um = /^until\s+(\d{4}-\d{2}-\d{2})$/.exec(last);
  const until = um ? um[1] : null;
  if (um) parts.pop();
  body = parts.join(' · ');
  return { line, date, text: body, until, struck };
}

export const isExpired = (e: Entry, on = today()) => !!e.until && e.until < on;

/** O texto que entra no prompt: sem entradas vencidas, e cortado no limite com um aviso honesto. */
export function loadForPrompt(text: string, on = today()): { text: string; cut: boolean; lines: number; bytes: number } {
  const kept = text.split('\n').filter((l) => { const e = parseEntry(l); return !e || (!e.struck && !isExpired(e, on)); });
  const all = kept.join('\n');
  const lines = kept.length, bytes = Buffer.byteLength(all, 'utf8');
  if (lines <= MAX_LINES && bytes <= MAX_BYTES) return { text: all, cut: false, lines, bytes };
  let out = '';
  for (const l of kept.slice(0, MAX_LINES)) { if (Buffer.byteLength(out + l + '\n', 'utf8') > MAX_BYTES) break; out += l + '\n'; }
  return { text: out.trimEnd(), cut: true, lines, bytes };
}

// ── Segredos ─────────────────────────────────────────────────────────────
const SECRETS: RegExp[] = [
  /\b(sk-(ant-|proj-)?[A-Za-z0-9_-]{16,})/g, /\b(gh[pousr]_[A-Za-z0-9]{20,})/g, /\b(AKIA[0-9A-Z]{16})\b/g, /\b(xox[abpr]-[A-Za-z0-9-]{10,})/g,
  /\b(AIza[0-9A-Za-z_-]{30,})/g, /\b(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/g,
  /((?:password|passwd|pwd|secret|token|api[_-]?key)\s*[:=]\s*)(\S{6,})/gi,
];
export function redact(text: string): string {
  let out = text;
  for (const re of SECRETS) out = out.replace(re, (m, a: string, b?: string) => (b && /[:=]\s*$/.test(a) ? `${a}«redacted ${b.length} chars»` : `«redacted ${m.length} chars»`));
  return out;
}

// ── Escrever ─────────────────────────────────────────────────────────────
export interface UpdateArgs { action: 'append' | 'replace' | 'remove' | 'supersede'; text?: string; oldText?: string; until?: string; source?: string }
export interface UpdateResult { ok: true; moved: string[]; message: string }

export class MemoryConflict extends Error {}

function entryLine(text: string, o: { until?: string; source?: string }): string {
  const clean = redact(text).replace(/\s*\n\s*/g, ' ').trim();
  return `- ${today()}${o.source ? ` · ${o.source}` : ''} · ${clean}${o.until && DATE.test(o.until) ? ` · until ${o.until}` : ''}`;
}

/** Aplica uma alteração ao MEMORY.md (texto) e devolve o novo texto, o que vai para o arquivo e a mensagem. */
export function applyUpdate(current: string, a: UpdateArgs): { text: string; archive: string[]; message: string } {
  const lines = current.split('\n');
  const archive: string[] = [];
  const findOnce = (needle: string) => {
    const n = needle.trim();
    if (!n) throw new MemoryConflict('old_text is empty.');
    const hits = lines.map((l, i) => (l.includes(n) ? i : -1)).filter((i) => i >= 0);
    if (hits.length !== 1) throw new MemoryConflict(hits.length ? `old_text matches ${hits.length} lines; quote more of the line so it matches exactly one.` : 'old_text doesn’t match any line in MEMORY.md (it may have changed: read it again).');
    return hits[0];
  };
  if ((a.action === 'append' || a.action === 'replace' || a.action === 'supersede') && (!a.text || !a.text.trim())) throw new MemoryConflict('text is empty.');
  if (a.text && a.text.length > ENTRY_MAX) throw new MemoryConflict(`One fact per call, at most ${ENTRY_MAX} characters. Put longer notes in memory/<topic>.md.`);
  if (a.text && a.text.split('\n').length > 20) throw new MemoryConflict('One fact per call (at most 20 lines).');
  let message = '';
  if (a.action === 'append') {
    const line = entryLine(a.text!, a);
    const same = lines.some((l) => { const e = parseEntry(l); return e && !e.struck && e.text.replace(/\s+/g, ' ').replace(/\.$/, '').toLowerCase() === parseEntry(line)!.text.replace(/\s+/g, ' ').replace(/\.$/, '').toLowerCase(); });
    if (same) return { text: current, archive, message: 'Already in memory: nothing changed.' };
    insertUnderHeading(lines, line);
    message = 'Saved.';
  } else if (a.action === 'replace') {
    const i = findOnce(a.oldText || '');
    lines[i] = entryLine(a.text!, a);
    message = 'Replaced.';
  } else if (a.action === 'remove') {
    const i = findOnce(a.oldText || '');
    archive.push(`${lines[i]} · removed ${today()}`);
    lines.splice(i, 1);
    message = 'Removed (kept in memory/archive.md).';
  } else {
    const i = findOnce(a.oldText || '');
    const e = parseEntry(lines[i]);
    archive.push(`- ~~${e ? e.text : lines[i].replace(/^\s*[-*]\s+/, '')}~~ · superseded ${today()}`);
    lines[i] = entryLine(a.text!, a);
    message = 'Superseded: the old line went to memory/archive.md.';
  }
  const room = makeRoom(lines.join('\n'));
  return { text: room.text, archive: [...archive, ...room.moved], message: room.moved.length ? `${message} To stay under ${MAX_LINES} lines / ${MAX_BYTES / 1000} KB, these moved to memory/archive.md:\n${room.moved.join('\n')}` : message };
}

/** Novas entradas entram antes da secção de resumos de conversas (que fica no fim). */
function insertUnderHeading(lines: string[], line: string) {
  const at = lines.findIndex((l) => /^##\s+Conversation summaries/i.test(l));
  if (at < 0) { while (lines.length && !lines[lines.length - 1].trim()) lines.pop(); lines.push(line); lines.push(''); return; }
  let i = at - 1;
  while (i > 0 && !lines[i].trim()) i--;
  lines.splice(i + 1, 0, line);
}

/** Tira linhas para o arquivo até caber: riscadas, vencidas, depois as datadas mais antigas (nunca as de saúde nem as sem data). */
export function makeRoom(text: string, on = today()): { text: string; moved: string[] } {
  const lines = text.split('\n');
  const fits = () => lines.length <= MAX_LINES && Buffer.byteLength(lines.join('\n'), 'utf8') <= MAX_BYTES;
  const moved: string[] = [];
  const pass = (pick: (e: Entry) => boolean) => {
    while (!fits()) {
      let best = -1;
      for (let i = 0; i < lines.length; i++) {
        const e = parseEntry(lines[i]);
        if (!e || !e.date || ALWAYS_CORE.test(e.text) || !pick(e)) continue;
        if (best < 0 || (e.date < (parseEntry(lines[best])!.date || ''))) best = i;
      }
      if (best < 0) return;
      moved.push(lines[best]);
      lines.splice(best, 1);
    }
  };
  pass((e) => e.struck);
  pass((e) => isExpired(e, on));
  pass(() => true);
  return { text: lines.join('\n'), moved };
}

/** Arquiva as entradas vencidas (corre ao arrancar e de 6 em 6 horas). Devolve quantas saíram. */
export function sweepExpired(file: string, archiveFile: string, on = today()): number {
  if (!existsSync(file)) return 0;
  const lines = readFileSync(file, 'utf8').split('\n');
  const out: string[] = [], gone: string[] = [];
  for (const l of lines) { const e = parseEntry(l); if (e && isExpired(e, on)) gone.push(`${l} · expired`); else out.push(l); }
  if (!gone.length) return 0;
  appendArchive(archiveFile, gone);
  writeAtomic(file, out.join('\n'));
  return gone.length;
}

export function appendArchive(archiveFile: string, lines: string[]) {
  if (!lines.length) return;
  if (!existsSync(archiveFile)) writeAtomic(archiveFile, '# Archive\n\nLines that left MEMORY.md (struck, expired, removed or moved to make room).\n\n');
  appendFileSync(archiveFile, lines.map(redact).join('\n') + '\n');
}

// ── Índice dos ficheiros de assunto ─────────────────────────────────────
export interface Topic { file: string; name: string; title: string; description: string; aliases: string[] }
const RESERVED = new Set(['archive.md', 'patterns.md']);

export function listTopics(memoryDir: string): Topic[] {
  if (!existsSync(memoryDir)) return [];
  const out: Topic[] = [];
  for (const e of readdirSync(memoryDir, { withFileTypes: true })) {
    if (!e.isFile() || !e.name.endsWith('.md') || RESERVED.has(e.name)) continue;
    const file = join(memoryDir, e.name);
    let head = '';
    try { head = readFileSync(file, 'utf8').slice(0, 2000); } catch { continue; }
    const fm = /^---\s*\n([\s\S]*?)\n---/.exec(head)?.[1] || '';
    const field = (k: string) => new RegExp(`^${k}:\\s*(.+)$`, 'm').exec(fm)?.[1]?.replace(/^["']|["']$/g, '').trim() || '';
    const aliases = field('aliases').replace(/^\[|\]$/g, '').split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    const title = field('title') || /^#\s+(.+)$/m.exec(head.replace(/^---[\s\S]*?---/, ''))?.[1]?.trim() || e.name.replace(/\.md$/, '');
    out.push({ file, name: e.name.replace(/\.md$/, ''), title, description: field('description'), aliases });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** O índice que entra no prompt (só nomes; o corpo lê-se com as ferramentas de ficheiros). */
export function topicIndex(memoryDir: string, maxTopics = 40, maxChars = 2000): string {
  const ts = listTopics(memoryDir);
  if (!ts.length) return '';
  let out = '';
  for (const t of ts.slice(0, maxTopics)) {
    const line = `- memory/${t.name}.md — ${t.title}${t.description ? `: ${t.description}` : ''}${t.aliases.length ? ` (also: ${t.aliases.join(', ')})` : ''}\n`;
    if (out.length + line.length > maxChars) { out += '- …\n'; break; }
    out += line;
  }
  return out.trimEnd();
}
