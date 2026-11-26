// O clipe de partículas forma-se enquanto o estado inicial da app carrega.
import { useEffect, useState } from 'react';
import { IntroCanvas } from '../ui/IntroCanvas.tsx';

interface Props {
  /** tempo mínimo até abrir (ms) */
  minMs?: number;
  /** o servidor já respondeu */
  ready?: boolean;
  still?: boolean;
  name?: string;
  onDone: () => void;
}

export function Opening({ minMs = 4200, ready = true, still = false, name, onDone }: Props) {
  const [elapsed, setElapsed] = useState(false);
  const [greeting] = useState(() => {
    const hour = new Date().getHours();
    return hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 19 ? 'Boa tarde' : 'Boa noite';
  });
  const reduced = still || matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    const t = setTimeout(() => setElapsed(true), reduced ? 600 : minMs);
    return () => clearTimeout(t);
  }, [minMs, reduced]);
  useEffect(() => { if (elapsed && ready) onDone(); }, [elapsed, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="opening">
      <IntroCanvas frac={0.34} cy={0.46} still={reduced} />
      {name !== undefined ? <div className="opening-greeting" role="status">
        <h1>{greeting}{name.trim() ? ', ' + name.trim() : ''}.</h1>
        <p>A abrir a Clipy…</p>
      </div> : <div className="opening-word" aria-label="Clipy">clipy</div>}
    </div>
  );
}
