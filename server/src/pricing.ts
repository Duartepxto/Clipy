// Preços públicos da API por 1M tokens (input, output), para estimar o custo
// quando a conta é uma subscrição (Pro/Max) e o Claude Code devolve 0.
// Cache: leitura ≈ 0,1× input · escrita ≈ 1,25× input.
import type { ModelUsage } from '../../shared/types.ts';

const PRICES: [RegExp, number, number][] = [
  [/opus/i, 5, 25],
  [/sonnet/i, 3, 15],
  [/haiku/i, 1, 5],
];

export const CACHE_READ = 0.1;
export const CACHE_WRITE = 1.25;

export function priceOf(model: string): { input: number; output: number } | null {
  const p = PRICES.find(([re]) => re.test(model || ''));
  return p ? { input: p[1], output: p[2] } : null;
}

/** Custo estimado (USD) de um conjunto de tokens num modelo. 0 se o modelo não for conhecido. */
export function estimateCostUsd(model: string, u: { input: number; output: number; cacheRead: number; cacheWrite: number }): number {
  const p = priceOf(model);
  if (!p) return 0;
  const inP = p.input / 1_000_000, outP = p.output / 1_000_000;
  return u.input * inP + u.output * outP + u.cacheRead * inP * CACHE_READ + u.cacheWrite * inP * CACHE_WRITE;
}

/** Nome curto e estável para agrupar (ex.: "claude-opus-4-8" → "opus"). */
export function modelFamily(model: string): string {
  return /opus/i.test(model) ? 'opus' : /sonnet/i.test(model) ? 'sonnet' : /haiku/i.test(model) ? 'haiku' : model || 'unknown';
}

/**
 * Tokens que contam para o limite semanal: tudo menos as leituras de cache
 * (que são baratas e repetem o contexto em cada passo).
 */
export const weeklyTokens = (u: Pick<ModelUsage, 'input' | 'output' | 'cacheWrite'>) => u.input + u.output + u.cacheWrite;
