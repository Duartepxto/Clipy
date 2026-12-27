// "Volto a ver daqui a 20 minutos": o agente marca uma hora e a mesma conversa acorda sozinha,
// mesmo que o Clipy tenha fechado e aberto entretanto.
import type { Wake } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { send } from './runtime.ts';
import { db, findAgent, findThread, readItems, save } from './store.ts';
import { id, now } from './util.ts';

export const WAKE_LIMITS = { perThread: 5, streak: 60, maxMs: 30 * 86_400_000 };
export const WAKE_FROM = 'Timer';

const changed = () => { save(); bus.emit({ type: 'wakes', wakes: db.wakes }); };

/** Quantas vezes seguidas esta conversa já acordou sozinha, sem uma mensagem tua pelo meio. */
function streak(threadId: string): number {
  let n = 0;
  for (const i of readItems(threadId).reverse()) {
    if (i.kind !== 'user') continue;
    if (i.from !== WAKE_FROM) break;
    n++;
  }
  return n;
}

export function setWake(agentId: string, threadId: string, inMs: number, note: string): Wake {
  if (!Number.isFinite(inMs) || inMs < 60_000) throw new Error('Pick a time at least 1 minute from now. For something shorter, wait for it in this turn.');
  if (inMs > WAKE_LIMITS.maxMs) throw new Error('Pick a time within the next 30 days.');
  if (!note.trim()) throw new Error('Say what to check, so you know what to do when you wake up.');
  if (db.wakes.filter((w) => w.threadId === threadId).length >= WAKE_LIMITS.perThread) throw new Error(`This conversation already has ${WAKE_LIMITS.perThread} timers. Cancel one first.`);
  if (streak(threadId) >= WAKE_LIMITS.streak) throw new Error('This conversation has woken itself up many times without a word from the user. Tell them where things stand and stop checking.');
  const w: Wake = { id: id('wk_'), agentId, threadId, at: now() + inMs, note: note.trim().slice(0, 600), createdAt: now() };
  db.wakes.push(w);
  changed();
  return w;
}

export function cancelWake(wid: string, threadId?: string): boolean {
  const w = db.wakes.find((x) => x.id === wid && (!threadId || x.threadId === threadId));
  if (!w) return false;
  db.wakes = db.wakes.filter((x) => x !== w);
  changed();
  return true;
}

const span = (ms: number) => { const m = Math.max(1, Math.round(ms / 60_000)); return m < 90 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`; };

export function runWakes(at = now()) {
  const ready = db.wakes.filter((w) => w.at <= at);
  if (!ready.length) return;
  db.wakes = db.wakes.filter((w) => w.at > at);
  changed();
  for (const w of ready) {
    const t = findThread(w.threadId);
    if (!t || !findAgent(w.agentId)) continue;
    const late = at - w.at > 5 * 60_000 ? ` Clipy was closed, so this is ${span(at - w.at)} late.` : '';
    send(w.agentId, `[Timer you set ${span(at - w.createdAt)} ago.${late}]\n${w.note}`, { threadId: t.id, from: WAKE_FROM });
  }
}

let timer: NodeJS.Timeout | undefined;
export function startWakes() { runWakes(); timer = setInterval(() => runWakes(), 10_000); }
export function stopWakes() { clearInterval(timer); }
