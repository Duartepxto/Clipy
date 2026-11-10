import { useEffect, useRef, useState } from 'react';
import type { EngineId } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, useStore } from '../store.ts';
import { Intro } from './Tour.tsx';

/**
 * Primeiro arranque: as partículas formam o Clipy, ele pergunta o nome e, em
 * baixo, vai dizendo o que está a fazer ("Olá, Duarte", "a abrir o mapa…")
 * até abrir.
 */
export function Onboarding() {
  const engines = useStore((s) => s.engines);
  const [intro, setIntro] = useState(true);
  const [name, setName] = useState('');
  const [started, setStarted] = useState(false);
  const [shown, setShown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const installed = engines.filter((e) => e.installed);
  const engine: EngineId = installed.find((e) => e.id === 'claude') ? 'claude' : installed[0]?.id || 'claude';

  // o que o Clipy vai dizendo, linha a linha
  const lines = [
    installed.length
      ? `Encontrei ${installed.map((e) => `${e.name} v${e.version}`).join(' e ')}`
      : 'Não encontrei o Claude Code nem o OpenCode (instalas depois, quando quiseres)',
    'A juntar a tua equipa: Max, Iris, Nova, Memo e Mila',
    'A abrir o mapa',
  ];
  const searching = 'A procurar as tuas engines…';

  const go = () => {
    if (!name.trim() || started) return;
    setStarted(true);
    setError(null);
    // uma linha nova a cada ~1,1 s; a última abre a app
    [700, 1800, 2900].forEach((t, i) => timers.current.push(setTimeout(() => setShown(i + 1), t)));
    timers.current.push(setTimeout(async () => {
      try { await api('POST', '/api/onboard', { name: name.trim(), engine, template: 'starter' }); }
      catch (e) { setError((e as Error).message); setStarted(false); setShown(0); }
    }, 4100));
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  if (intro) return <Intro onDone={() => setIntro(false)} />;

  const progress = started ? Math.min(100, 12 + shown * 28) : 0;
  const state = !started ? 'idle' : shown >= 3 ? 'happy' : 'talk';
  const first = name.trim().split(/\s+/)[0];

  return (
    <div className="onboard">
      <div className="onb-card">
        <div className="onb-top">
          <img src="./favicon.svg" alt="" width={22} />
          <div className="onb-steps"><i className="on" style={{ transform: `scaleX(${started ? progress / 100 : 1})`, transformOrigin: 'left', transition: 'transform .9s cubic-bezier(.2,.8,.2,1)' }} /></div>
        </div>
        <div className="onb-hero"><Face shape="clip" color="#e6e8eb" size={170} state={state} assemble /></div>

        {!started ? (
          <div className="onb-body">
            <h1>Olá. Eu sou o Clipy.</h1>
            <p>Vou juntar uma equipa de agentes à tua volta. Eles trabalham no teu computador, com as tuas contas, e mostram-te o que fazem.</p>
            <label className="field"><span>Como te chamas?</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} placeholder="O teu nome" /></label>
            {error && <p className="hint warn">{error}</p>}
          </div>
        ) : (
          <div className="onb-body">
            <h1 key="hi" className="onb-hi">Olá, {first}.</h1>
            <ul className="onb-log">
              <li className="on"><Mark done={shown >= 1} />{shown >= 1 ? lines[0] : searching}</li>
              {lines.slice(1).map((l, i, all) => shown >= i + 1 && <li key={l} className="on"><Mark done={i < all.length - 1 && shown >= i + 2} />{l}</li>)}
            </ul>
          </div>
        )}

        <div className="onb-foot">
          <span />
          {!started && <button className="btn primary" disabled={!name.trim()} onClick={go}>Continuar</button>}
        </div>
      </div>
    </div>
  );
}

function Mark({ done }: { done: boolean }) {
  return <span className={`onb-mark ${done ? 'done' : ''}`}>{done ? <Icon name="check" size={13} stroke={2.4} /> : <span className="spin" />}</span>;
}
