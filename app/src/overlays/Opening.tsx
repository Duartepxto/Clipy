// A abertura do Clipy: o clipe de partículas (pequeno) forma-se, os olhos
// acordam e seguem o rato. Sem texto e sem botões; abre sozinha.
import { useEffect, useState } from 'react';
import { IntroCanvas } from '../ui/IntroCanvas.tsx';

interface Props {
  /** tempo mínimo até abrir (ms) */
  minMs?: number;
  /** o servidor já respondeu */
  ready?: boolean;
  still?: boolean;
  onDone: () => void;
}

export function Opening({ minMs = 4200, ready = true, still = false, onDone }: Props) {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setElapsed(true), still ? 600 : minMs);
    return () => clearTimeout(t);
  }, [minMs, still]);
  useEffect(() => { if (elapsed && ready) onDone(); }, [elapsed, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="opening">
      <IntroCanvas frac={0.34} cy={0.46} still={still} />
      <div className="opening-word" aria-label="Clipy">clipy</div>
    </div>
  );
}
