// Animação de início: o Clipy é feito de partículas. Juntam-se num volume à volta do
// arame do clipe, a rodar em 3D, e os olhos abrem-se e seguem o rato.
// O motor é o mesmo da app do telemóvel (android/app/src/main/assets/intro.js).
import { useEffect, useRef } from 'react';
import '../../../android/app/src/main/assets/intro.js';

interface Props { frac?: number; cy?: number; onFormed?: () => void; still?: boolean; maxH?: number }
type Intro = { stop: () => void };
const engine = () => (window as unknown as { ClipyIntro: { mount: (c: HTMLCanvasElement, o: object) => Intro } }).ClipyIntro;

export function IntroCanvas({ frac = 0.5, cy = 0.5, onFormed, still = false, maxH }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(onFormed);
  done.current = onFormed;
  useEffect(() => {
    const intro = engine().mount(ref.current!, { frac, cy, still, maxH, onDone: () => done.current?.() });
    return () => intro.stop();
  }, [frac, cy, still, maxH]);
  return <canvas ref={ref} className="intro-canvas" aria-hidden="true" />;
}
