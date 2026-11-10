import { useState } from 'react';
import type { EngineId } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { api, useStore } from '../store.ts';
import { Intro } from './Tour.tsx';
import { Opening } from './Opening.tsx';

/**
 * Primeiro arranque: o clipe forma-se de partículas e diz olá em várias línguas;
 * pergunta o nome; depois diz "Olá, Nome" e conta o que está a fazer até abrir.
 */
export function Onboarding() {
  const engines = useStore((s) => s.engines);
  const reduce = useStore((s) => s.settings.reduceMotion);
  const [intro, setIntro] = useState(true);
  const [name, setName] = useState('');
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const installed = engines.filter((e) => e.installed);
  const engine: EngineId = installed.find((e) => e.id === 'claude') ? 'claude' : installed[0]?.id || 'claude';

  const finish = async () => {
    try { await api('POST', '/api/onboard', { name: name.trim(), engine, template: 'starter' }); }
    catch (e) { setError((e as Error).message); setStarted(false); }
  };

  if (intro) return <Intro onDone={() => setIntro(false)} />;
  if (started) return <div className="splash in-onb"><Opening name={name} steps still={reduce} onDone={() => void finish()} /></div>;

  return (
    <div className="onboard">
      <div className="onb-card">
        <div className="onb-top">
          <img src="./favicon.svg" alt="" width={22} />
          <div className="onb-steps"><i className="on" /></div>
        </div>
        <div className="onb-hero"><Face shape="clip" color="#e6e8eb" size={170} state="idle" assemble /></div>
        <div className="onb-body">
          <h1>Olá. Eu sou o Clipy.</h1>
          <p>Vou juntar uma equipa de agentes à tua volta. Eles trabalham no teu computador, com as tuas contas, e mostram-te o que fazem.</p>
          <label className="field"><span>Como te chamas?</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && setStarted(true)} placeholder="O teu nome" /></label>
          {error && <p className="hint warn">{error}</p>}
        </div>
        <div className="onb-foot">
          <span />
          <button className="btn primary" disabled={!name.trim()} onClick={() => setStarted(true)}>Continuar</button>
        </div>
      </div>
    </div>
  );
}
