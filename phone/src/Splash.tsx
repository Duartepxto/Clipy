// A abertura da app do telemóvel, sempre que a abres: o Clipy dourado forma-se em
// partículas, com a luz por cima, e a app aparece por baixo. Um toque salta.
import { useEffect, useRef, useState } from 'react';
import { getState } from './store.ts';
import '../../android/app/src/main/assets/intro.js';

type Intro = { stop: () => void };
const engine = () => (window as unknown as { ClipyIntro?: { mount: (c: HTMLCanvasElement, o: object) => Intro } }).ClipyIntro;

export function Splash() {
  // quem vem de um aviso quer a conversa já, sem abertura
  const [phase, setPhase] = useState<'on' | 'out' | 'gone'>(() => (getState().view.kind === 'chat' || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'gone' : 'on'));
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (phase === 'gone') return;
    const it = cv.current ? engine()?.mount(cv.current, { frac: 0.34, cy: 0.44 }) : null;
    const a = setTimeout(() => setPhase('out'), 3600);
    return () => { clearTimeout(a); it?.stop(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (phase === 'out') { const b = setTimeout(() => setPhase('gone'), 600); return () => clearTimeout(b); } }, [phase]);
  if (phase === 'gone') return null;
  return (
    <div className={`splash ${phase}`} onClick={() => setPhase('out')} aria-hidden="true">
      <canvas ref={cv} />
      <span className="splash-word">clipy</span>
    </div>
  );
}
