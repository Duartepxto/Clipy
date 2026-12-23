// Orçamento diário por agente: quanto já gastou hoje (dia local) e se pode começar outro turno.
// O gasto vem do custo que cada engine reporta no fim do turno (ou da estimativa por modelo).
import type { Agent, Item } from '../../shared/types.ts';
import { db, readItems } from './store.ts';

let day = '';
const spent = new Map<string, number>();
const seeded = new Set<string>();

const startOfDay = (at = Date.now()) => { const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** Meia-noite local seguinte: quando o orçamento do dia volta a zero. */
export const nextDay = (at = Date.now()) => { const d = new Date(startOfDay(at)); d.setDate(d.getDate() + 1); return d.getTime(); };

function rollover() {
  const today = new Date().toDateString();
  if (day !== today) { day = today; spent.clear(); seeded.clear(); }
}

type Turn = Extract<Item, { kind: 'turn' }>;
export const turnCost = (t: Turn) => t.costUsd || (t.models || []).reduce((s, m) => s + (m.costUsd || 0), 0);

/** Gasto de hoje. Na primeira vez lê as transcrições do agente; depois soma em memória. */
export function spentToday(agentId: string): number {
  rollover();
  if (!seeded.has(agentId)) {
    seeded.add(agentId);
    const from = startOfDay();
    let usd = 0;
    for (const th of db.threads) {
      if (th.agentId !== agentId || th.updatedAt < from) continue;
      for (const it of readItems(th.id)) if (it.kind === 'turn' && it.ts >= from) usd += turnCost(it);
    }
    spent.set(agentId, usd);
  }
  return spent.get(agentId) || 0;
}

/** Chamado no fim de cada turno, depois de o item do turno estar gravado. */
export function addSpend(agentId: string, usd: number) {
  rollover();
  if (!seeded.has(agentId)) { spentToday(agentId); return; } // a leitura já inclui este turno
  if (usd > 0) spent.set(agentId, (spent.get(agentId) || 0) + usd);
}

/** O agente chegou ao limite do dia (sem limite definido, nunca). */
export function overBudget(agent: Agent): boolean {
  const cap = agent.dailyBudgetUsd;
  return !!cap && cap > 0 && spentToday(agent.id) >= cap;
}
