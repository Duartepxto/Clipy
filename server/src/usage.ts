// Uso agregado, lido das transcrições: por agente, por modelo e por semana.
//
// Semana de uso (como o limite semanal do plano Claude): começa às 00:00 UTC do
// dia da primeira mensagem e dura 7 dias. A seguinte só começa na primeira
// mensagem depois de a anterior acabar.
import type { Item, ModelUsage, UsageReport } from '../../shared/types.ts';
import { estimateCostUsd, modelFamily, weeklyTokens } from './pricing.ts';
import { standardCredits } from '../../shared/codex.ts';
import { db, readItems } from './store.ts';
import { planLimits } from './plan.ts';

const DAY = 86_400_000;
const WEEK = 7 * DAY;
const utcMidnight = (ts: number) => Math.floor(ts / DAY) * DAY;

type Turn = Extract<Item, { kind: 'turn' }>;
interface Tally { turns: number; tokens: number; costUsd: number }
const tally = (): Tally => ({ turns: 0, tokens: 0, costUsd: 0 });

/** Modelos de um turno; turnos antigos (sem detalhe) contam como o modelo do agente. */
function turnModels(t: Turn, agentModel: string): ModelUsage[] {
  if (t.models?.length) return t.models;
  // turnos antigos só guardam o tamanho do contexto (quase tudo leituras de cache):
  // contam como cache (fora do limite semanal) e com o custo que a engine registou
  const tokens = t.tokens || 0;
  const u = { input: 0, output: 0, cacheRead: tokens, cacheWrite: 0 };
  return [{ model: agentModel, ...u, costUsd: t.costUsd || estimateCostUsd(agentModel, u) }];
}

export function usageReport(at = Date.now()): UsageReport {
  const since = at - WEEK;
  const agentModel = new Map(db.agents.map((a) => [a.id, a.model]));
  const turns: { agentId: string; codex: boolean; t: Turn }[] = [];
  for (const th of db.threads) {
    for (const it of readItems(th.id)) if (it.kind === 'turn') turns.push({ agentId: th.agentId, codex: !!th.engineSessionId?.startsWith('codex:'), t: it });
  }
  turns.sort((a, b) => a.t.ts - b.t.ts);

  const agents: UsageReport['agents'] = {};
  const models: UsageReport['models'] = {};
  const totals = tally();
  const codex: UsageReport['codex'] = { measuredTurns: 0, missingTurns: 0, tokens: 0, credits: 0 };
  const weeks: { start: number; end: number; tokens: number; costUsd: number }[] = [];
  let cur: (typeof weeks)[number] | null = null;

  for (const { agentId, t, codex: codexThread } of turns) {
    const ms = codexThread && !t.models?.length ? [] : turnModels(t, agentModel.get(agentId) || 'default');
    const tokens = ms.reduce((s, m) => s + weeklyTokens(m), 0);
    const cost = t.costUsd || ms.reduce((s, m) => s + m.costUsd, 0);
    if (!cur || t.ts >= cur.end) { cur = { start: utcMidnight(t.ts), end: utcMidnight(t.ts) + WEEK, tokens: 0, costUsd: 0 }; weeks.push(cur); }
    cur.tokens += tokens; cur.costUsd += cost;
    if (t.ts < since) continue;
    const measured = ms.filter(m => m.codex);
    if (measured.length) {
      codex.measuredTurns++;
      for (const m of measured) {
        codex.tokens += m.input + m.cacheRead + m.output;
        const credits = standardCredits(m);
        codex.credits = credits !== null && codex.credits !== null ? codex.credits + credits : null;
      }
    } else if (codexThread && !ms.length) codex.missingTurns++;
    const a = (agents[agentId] ||= { ...tally(), estimated: false });
    a.turns++; a.tokens += tokens; a.costUsd += cost; a.estimated ||= !!t.estimated;
    totals.turns++; totals.tokens += tokens; totals.costUsd += cost;
    for (const m of ms) {
      const k = modelFamily(m.model);
      const x = (models[k] ||= { ...tally(), input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
      x.turns++; x.tokens += weeklyTokens(m); x.costUsd += m.costUsd;
      x.input += m.input; x.output += m.output; x.cacheRead += m.cacheRead; x.cacheWrite += m.cacheWrite;
    }
  }

  const limit = Math.max(1, db.settings.weeklyTokenLimit || 1);
  const open = cur && at < cur.end ? cur : null;
  return {
    since, agents, models, totals, codex,
    week: { start: open?.start ?? null, resetsAt: open?.end ?? null, tokens: open?.tokens || 0, costUsd: open?.costUsd || 0, limit, pct: Math.min(1, (open?.tokens || 0) / limit) },
    weeks: weeks.filter((w) => w !== open).reverse().slice(0, 8),
    plan: planLimits(),
  };
}
