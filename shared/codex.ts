import type { Effort, EngineInfo, ModelUsage } from './types.ts';

// https://learn.chatgpt.com/docs/pricing#token-rates (Standard, credits per million)
const rates: Record<string, [number, number, number]> = {
  'gpt-6.2-astra': [200, 10, 1000], 'gpt-6-astra': [250, 25, 1250],
  'gpt-6.2-sol': [50, 2.5, 250], 'gpt-6.1-sol': [50, 2.5, 250],
  'gpt-6.1-terra': [25, 1.25, 125], 'gpt-6-sol': [50, 5, 250],
  'gpt-6-luna': [2.5, 0.25, 12.5], 'gpt-5.6-sol': [100, 10, 500],
  'gpt-5.6-terra': [50, 5, 300], 'gpt-5.6-luna': [5, 0.5, 30],
};
export function creditRates(model: string) {
  return Object.hasOwn(rates, model) ? rates[model] : null;
}
export function standardCredits(u: Pick<ModelUsage, 'model' | 'input' | 'cacheRead' | 'output'>) {
  const rate = creditRates(u.model);
  return rate ? (u.input * rate[0] + u.cacheRead * rate[1] + u.output * rate[2]) / 1_000_000 : null;
}

export function catalogModel(engine: EngineInfo | undefined, id: string) {
  return engine?.models.find(m => id === 'default' && engine.id === 'codex' ? m.isDefault : m.id === id);
}

export function selectedEffort(current: Effort, model: ReturnType<typeof catalogModel>) {
  const requested = current === 'max' && !model?.efforts?.includes('max') ? 'xhigh' : current;
  return model?.efforts?.includes(requested) ? requested : model?.defaultEffort;
}
