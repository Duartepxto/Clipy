import { cloneElement, useEffect, useRef, useState, type ReactElement } from 'react';

const still = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
type El = ReactElement<{ className?: string; inert?: boolean }>;

/** Deixa um elemento sair a animar: quando deixa de haver filho, o último fica mais um instante com a classe `out`. */
export function Linger({ ms, children }: { ms: number; children: El | false | null | undefined }) {
  const last = useRef<El | null>(null);
  const [, redraw] = useState(0);
  const here = !!children;
  if (children) last.current = children;
  else if (last.current && still()) last.current = null;
  useEffect(() => {
    if (here) return;
    const t = setTimeout(() => { if (last.current) { last.current = null; redraw((n) => n + 1); } }, ms);
    return () => clearTimeout(t);
  }, [here, ms]);
  if (children) return children;
  // o mesmo elemento e a mesma chave: a página não se monta outra vez só para sair
  return last.current && cloneElement(last.current, { className: `${last.current.props.className || ''} out`, inert: true });
}
