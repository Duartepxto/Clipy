// Animação de início: partículas voam até ao desenho do clipe e viram arame de metal
// nítido, com um brilho a correr por ele; os olhos abrem, piscam e seguem o rato.
// O motor está na marca (brand/mascot/clip-wire.js) e é o mesmo do site e do trailer.
import { useEffect, useRef } from 'react';
import { createIntro } from '../../../brand/mascot/clip-wire.js';

interface Props { frac?: number; cy?: number; onFormed?: () => void; still?: boolean; maxH?: number }

export function IntroCanvas({ frac = 0.5, cy = 0.5, onFormed, still = false, maxH }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(onFormed);
  done.current = onFormed;
  useEffect(() => {
    const intro = createIntro(ref.current!, { frac, cy, still, maxH, onFormed: () => done.current?.() });
    return () => intro.destroy();
  }, [frac, cy, still, maxH]);
  return <canvas ref={ref} className="intro-canvas" aria-hidden="true" />;
}
