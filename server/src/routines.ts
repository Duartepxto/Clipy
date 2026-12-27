// Rotinas: trabalho agendado que cada agente faz sozinho.
import type { Routine } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { inferCheck, runCheck } from './checks.ts';
import { addTurnHooks, send } from './runtime.ts';
import { db, findAgent, findThread, readItems, save } from './store.ts';
import { now } from './util.ts';

export function nextRun(r: Routine, from = now()): number | null {
  if (!r.enabled) return null;
  if (r.schedule.kind === 'hook') return null; // só corre quando alguém chama o endereço
  if (r.schedule.kind === 'once') return r.lastRunAt ? null : r.schedule.at;
  if (r.schedule.kind === 'interval') {
    const step = Math.max(5, r.schedule.minutes) * 60_000;
    return (r.lastRunAt || r.createdAt) + step;
  }
  const [h, m] = r.schedule.time.split(':').map(Number);
  const days = r.schedule.days?.length ? r.schedule.days : [0, 1, 2, 3, 4, 5, 6];
  for (let i = 0; i < 8; i++) {
    const d = new Date(from);
    d.setDate(d.getDate() + i);
    d.setHours(h || 0, m || 0, 0, 0);
    if (d.getTime() > from && days.includes(d.getDay())) return d.getTime();
  }
  return null;
}

/** Rotinas "só avisa se houver algo": o agente responde com esta frase quando não há nada. */
export const NOTHING = 'NOTHING TO REPORT';
const QUIET_ASK = `\n\nIf there is nothing that needs my attention, reply with exactly "${NOTHING}" and nothing else.`;
export const saidNothing = (text: string) => new RegExp(`^\\W*${NOTHING}\\W*$`, 'i').test(text.trim());

/** No fim de um turno de uma rotina silenciosa sem novidades, a conversa é arquivada (não aparece em Hoje). */
export function settleQuiet(threadId: string) {
  const t = findThread(threadId);
  const r = t?.origin?.kind === 'routine' ? db.routines.find((x) => x.id === (t.origin as { routineId: string }).routineId) : undefined;
  if (!t || !r?.quiet || t.archived) return;
  const last = [...readItems(t.id)].reverse().find((i) => i.kind === 'text');
  if (last?.kind !== 'text' || !saidNothing(last.text)) return;
  t.archived = true;
  save();
  bus.emit({ type: 'thread', thread: t });
}

/** À hora marcada: se a rotina sabe verificar sozinha, só acorda o agente quando há algo. */
export async function runDue(r: Routine): Promise<boolean> {
  const agent = findAgent(r.agentId);
  if (!agent) return false;
  if (!r.quiet || !r.check || r.schedule.kind === 'once' || r.schedule.kind === 'hook') { runRoutine(r); return true; }
  const { check, prompt } = r;
  const { news, seen } = await runCheck(r, agent);
  // enquanto verificava, a rotina pode ter sido apagada, desligada ou mudada
  if (!db.routines.includes(r) || !r.enabled || !r.quiet || r.check !== check || r.prompt !== prompt) return false;
  if (news) {
    const threadId = runRoutine(r);
    if (seen) r.seen = seen; else delete r.seen;
    if (threadId) checking.set(threadId, r.id);
    save();
    return true;
  }
  r.lastRunAt = r.checkedAt = now();
  r.saved = (r.saved || 0) + 1;
  save();
  bus.emit({ type: 'routine', routine: r });
  return false;
}

/** Conversas abertas por uma verificação: se o agente falhar, a novidade volta a contar como nova. */
const checking = new Map<string, string>();
function forgetSeen(threadId: string) {
  const r = db.routines.find((x) => x.id === checking.get(threadId));
  checking.delete(threadId);
  if (r) { delete r.seen; save(); }
}

export function runRoutine(r: Routine, extra = ''): string | undefined {
  if (!findAgent(r.agentId)) return;
  rescheduled(r.id);
  r.lastRunAt = now();
  if (r.schedule.kind === 'once') r.enabled = false;
  save();
  bus.emit({ type: 'routine', routine: r });
  return send(r.agentId, r.prompt + extra + (r.quiet ? QUIET_ASK : ''), { origin: { kind: 'routine', routineId: r.id } }).id;
}

let timer: NodeJS.Timeout | null = null;
const due = new Map<string, number>();

export function startRoutines() {
  for (const r of db.routines) if (r.quiet && !r.check) { const check = inferCheck(r.prompt); if (check) r.check = check; }
  addTurnHooks({ onFailure: forgetSeen, onIdle: (threadId, info) => { if (info.ok) checking.delete(threadId); } });
  const tick = () => {
    const t = now();
    for (const r of db.routines) {
      if (!r.enabled) { due.delete(r.id); continue; }
      let at = due.get(r.id);
      if (at === undefined) { at = nextRun(r, Math.max(t - 60_000, r.lastRunAt || 0)) ?? Infinity; due.set(r.id, at); }
      // a verificação pode demorar: a hora seguinte só se calcula quando acabar
      if (at <= t) { due.set(r.id, Infinity); void runDue(r).catch((e) => console.error(e)).finally(() => due.delete(r.id)); }
    }
  };
  bus.on((e) => { if (e.type === 'item' && e.item.kind === 'turn') settleQuiet(e.threadId); });
  timer = setInterval(tick, 20_000);
  tick();
}

export function rescheduled(id: string) { due.delete(id); }
export function stopRoutines() { if (timer) clearInterval(timer); }
