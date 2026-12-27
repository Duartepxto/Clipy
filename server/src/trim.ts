// Um resultado enorme de uma ferramenta enche a conversa e paga-se em cada passo seguinte.
// Fica o princípio e o fim; o resto vai para um ficheiro que o agente lê aos poucos, se precisar.
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { redact } from './memory-notes.ts';
import { HOME } from './store.ts';
import { id } from './util.ts';

export const RESULT_MAX = 24_000;
const HEAD = 9000, TAIL = 5000;
const DIR = join(HOME, 'results');

export function trimResult(text: string): string {
  if (text.length <= RESULT_MAX) return text;
  const file = join(DIR, `${id('res_')}.txt`);
  try { mkdirSync(DIR, { recursive: true }); writeFileSync(file, redact(text)); } catch { return `${text.slice(0, HEAD)}\n\n[… cut: ${text.length} characters in all]\n\n${text.slice(-TAIL)}`; }
  return `${text.slice(0, HEAD)}\n\n[… cut by Clipy: ${text.length - HEAD - TAIL} characters left out. The whole result is in ${file}; search it or read the part you need, don’t load all of it.]\n\n${text.slice(-TAIL)}`;
}

/** Aplica o corte a um resultado MCP ({ content: [{ type: 'text', text }] }). */
export function trimContent<T>(result: T): T {
  const r = result as { content?: { type?: string; text?: string }[] };
  if (!Array.isArray(r?.content)) return result;
  return { ...r, content: r.content.map((c) => (c?.type === 'text' && typeof c.text === 'string' ? { ...c, text: trimResult(c.text) } : c)) } as T;
}

/** Os ficheiros são de passagem: ao fim de 3 dias saem. */
export function sweepResults(at = Date.now()) {
  try {
    for (const f of readdirSync(DIR)) if (/^res_[\w-]+\.txt$/.test(f) && at - statSync(join(DIR, f)).mtimeMs > 3 * 86_400_000) rmSync(join(DIR, f), { force: true });
  } catch { /* ainda não há pasta */ }
}
