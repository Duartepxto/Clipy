// Movimento do telemóvel: a cara do agente viaja da lista para a conversa, e as linhas deslizam quando a ordem muda.
import { useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduce';

type Doc = Document & { startViewTransition?: (f: () => void) => { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void> } };
let moving = false;
/** Troca de ecrã com transição. `face` é o agente cuja cara liga os dois ecrãs. */
export function travel(to: 'in' | 'out' | 'tab', face: string | null, change: () => void) {
  const d = document as Doc;
  if (!d.startViewTransition || moving || document.hidden || calm()) { change(); return; }
  moving = true;
  const root = document.documentElement;
  root.dataset.travel = to;
  const mark = () => {
    document.querySelectorAll<HTMLElement>('[data-face]').forEach((e) => { e.style.viewTransitionName = face && e.dataset.face === face ? 'agent-face' : ''; });
  };
  mark();
  const end = () => { moving = false; delete root.dataset.travel; document.querySelectorAll<HTMLElement>('[data-face]').forEach((e) => { e.style.viewTransitionName = ''; }); };
  const t = d.startViewTransition(() => { flushSync(change); mark(); });
  // uma transição saltada (ecrã apagado a meio) não é um erro: o ecrã já mudou
  t.ready.catch(() => undefined);
  t.finished.then(end, end);
}

/** As linhas marcadas com data-flip deslizam para o lugar novo em vez de saltar. */
export function useFlip<T extends HTMLElement>(order: string) {
  const ref = useRef<T>(null);
  const was = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const now = new Map<string, number>();
    el.querySelectorAll<HTMLElement>('[data-flip]').forEach((row) => {
      const id = row.dataset.flip!, y = row.offsetTop, before = was.current.get(id);
      now.set(id, y);
      if (before !== undefined && before !== y && !calm()) row.animate([{ transform: `translateY(${before - y}px)` }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.2,.9,.25,1)' });
    });
    was.current = now;
  }, [order]);
  return ref;
}

/** Um toque leve na mão ao aprovar ou enviar (só onde o telemóvel o faz). */
export const tap = (ms = 12) => { try { navigator.vibrate?.(ms); } catch { /* sem vibração */ } };
