// Um agente às voltas: a mesma ação com o mesmo resultado, muitas vezes no mesmo turno.
// Primeiro leva um aviso no meio do trabalho; se continuar, o turno pára.
import { createHash } from 'node:crypto';

export const LOOP_WARN = 5, LOOP_STOP = 10;
/** Ações que se repetem por natureza (etiqueta no mapa, esperar por uma decisão). */
const FREE = /clipy_(?:status|ask_user|request_permission)|TodoWrite|Task(?:Create|Update|List|Get)/;

export class LoopWatch {
  private seen = new Map<string, number>();
  private open = new Map<string, string>();
  private warned = false;

  start(toolId: string, name: string, input: string | undefined) {
    if (!FREE.test(name)) this.open.set(toolId, `${name}\n${input || ''}`);
  }

  /** Diz o que fazer depois de uma ação acabar. */
  done(toolId: string, output: string | undefined): 'ok' | 'warn' | 'stop' {
    const what = this.open.get(toolId);
    if (what === undefined) return 'ok';
    this.open.delete(toolId);
    // tempos e números de linha mudam a cada tentativa e não são novidade
    const same = (output || '').replace(/\d+(?:[.,:]\d+)*/g, '#');
    const key = createHash('sha256').update(`${what}\n${same}`).digest('hex');
    const n = (this.seen.get(key) || 0) + 1;
    this.seen.set(key, n);
    if (n >= LOOP_STOP) return 'stop';
    if (n >= LOOP_WARN && !this.warned) { this.warned = true; return 'warn'; }
    return 'ok';
  }

  reset() { this.seen.clear(); this.open.clear(); this.warned = false; }
}
export const LOOP_NOTE = '[From Clipy, not from the user] You have done the same action several times with the same result. Stop repeating it: work out why it isn’t changing and try a different way. If nothing else is left to try, end your turn and say in one or two sentences what blocks you.';
