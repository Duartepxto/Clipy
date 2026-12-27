// Limites do plano Claude (janela de 5 horas, semanal…), lidos do `rate_limit_event`
// que o Claude Code manda em cada turno. Não traz percentagens: diz se ainda é permitido
// ("allowed" / "allowed_warning" / "rejected") e quando a janela reinicia.
import { bus } from './bus.ts';
import { now } from './util.ts';

export interface PlanLimit { type: string; status: string; resetsAt: number | null; updatedAt: number }
const limits = new Map<string, PlanLimit>();

export function notePlanLimit(type: string, status: string, resetsAtSec?: number) {
  const prev = limits.get(type);
  const next: PlanLimit = { type, status, resetsAt: resetsAtSec ? resetsAtSec * 1000 : null, updatedAt: now() };
  limits.set(type, next);
  if (!prev || prev.status !== next.status || prev.resetsAt !== next.resetsAt) bus.emit({ type: 'plan', limits: planLimits() });
}

/** O que se sabe agora (as janelas que já reiniciaram contam como permitidas). */
export function planLimits(): PlanLimit[] {
  const t = now();
  return [...limits.values()].map((l) => (l.resetsAt && l.resetsAt <= t && l.status !== 'allowed' ? { ...l, status: 'allowed' } : l));
}

/** Até quando o plano está bloqueado (a janela bloqueada que reinicia mais tarde), ou null. */
export function blockedUntil(): number | null {
  const t = now();
  const hit = planLimits().filter((l) => l.status === 'rejected' && l.resetsAt && l.resetsAt > t).map((l) => l.resetsAt!);
  return hit.length ? Math.max(...hit) : null;
}

export const planLabel = (type: string) => (/five|5/.test(type) ? '5-hour' : /seven|week/.test(type) ? 'weekly' : /opus/.test(type) ? 'Opus weekly' : type.replace(/_/g, ' '));

/** Que tipo de falha é: limite do plano, sobrecarga do serviço, rede, ou definitiva. */
export function classifyError(error: string): 'limit' | 'overloaded' | 'network' | 'fatal' | 'other' {
  if (/usage limit|limit reached|rate.?limit|too many requests|\b429\b/i.test(error)) return 'limit';
  if (/overloaded|\b529\b|\b50[023]\b|internal server error|service unavailable/i.test(error)) return 'overloaded';
  if (/ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|network|fetch failed|timed? ?out/i.test(error)) return 'network';
  if (/auth|log ?in|credit|quota|permission|disabled|not allowed|forbidden|\b40[13]\b|api key|billing|admin|not installed|ENOENT|selected model|model.*(not exist|not found|access)|invalid model/i.test(error)) return 'fatal';
  return 'other';
}
