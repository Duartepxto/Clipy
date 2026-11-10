import type { ServerEvent } from '../../shared/types.ts';

type Listener = (e: ServerEvent) => void;
const listeners = new Set<Listener>();

export const bus = {
  on(fn: Listener) { listeners.add(fn); return () => listeners.delete(fn); },
  emit(e: ServerEvent) { for (const fn of listeners) { try { fn(e); } catch { /* um cliente com erro não pode parar os outros */ } } },
};
