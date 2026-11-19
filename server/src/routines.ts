// Rotinas: trabalho agendado que cada agente faz sozinho.
import type { Routine } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { send } from './runtime.ts';
import { db, findAgent, save } from './store.ts';
import { now } from './util.ts';

export function nextRun(r: Routine, from = now()): number | null {
  if (!r.enabled) return null;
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

export function runRoutine(r: Routine) {
  if (!findAgent(r.agentId)) return;
  rescheduled(r.id);
  r.lastRunAt = now();
  if (r.schedule.kind === 'once') r.enabled = false;
  save();
  bus.emit({ type: 'routine', routine: r });
  send(r.agentId, r.prompt, { origin: { kind: 'routine', routineId: r.id } });
}

let timer: NodeJS.Timeout | null = null;
const due = new Map<string, number>();

export function startRoutines() {
  const tick = () => {
    const t = now();
    for (const r of db.routines) {
      if (!r.enabled) { due.delete(r.id); continue; }
      let at = due.get(r.id);
      if (at === undefined) { at = nextRun(r, Math.max(t - 60_000, r.lastRunAt || 0)) ?? Infinity; due.set(r.id, at); }
      if (at <= t) { runRoutine(r); due.set(r.id, nextRun(r, t + 1000) ?? Infinity); }
    }
  };
  timer = setInterval(tick, 20_000);
  tick();
}

export function rescheduled(id: string) { due.delete(id); }
export function stopRoutines() { if (timer) clearInterval(timer); }
