import { useState } from 'react';
import type { EngineId } from '../../../shared/types.ts';
import { IntroCanvas } from '../ui/IntroCanvas.tsx';
import { api, useStore } from '../store.ts';
import { Opening } from './Opening.tsx';

/**
 * Primeiro arranque: o clipe forma-se em arame e, quando abre os olhos, apresenta-se
 * e pergunta o nome. Depois a abertura leva-te ao mapa.
 */
export function Onboarding() {
  const engines = useStore((s) => s.engines);
  const reduce = useStore((s) => s.settings.reduceMotion);
  const [awake, setAwake] = useState(false);
  const [name, setName] = useState('');
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const installed = engines.filter((e) => e.installed);
  // prefere uma engine que já tenha sessão iniciada; senão a primeira instalada
  const engine: EngineId = (installed.find((e) => e.signedIn) || installed.find((e) => e.id === 'claude') || installed[0])?.id || 'claude';
  const found = installed.map((e) => e.name);

  const finish = async () => {
    try { await api('POST', '/api/onboard', { name: name.trim(), engine, template: 'starter' }); }
    catch (e) { setError((e as Error).message); setStarted(false); }
  };
  const go = () => { if (name.trim()) setStarted(true); };

  if (started) return <div className="splash in-onb"><Opening minMs={3200} still={reduce} onDone={() => void finish()} /></div>;

  return (
    <div className={`welcome ${awake ? 'awake' : ''}`}>
      <div className="wel-art"><IntroCanvas frac={0.7} cy={0.5} maxH={430} still={reduce} onFormed={() => setAwake(true)} /></div>
      <form className="wel-copy" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <span className="wel-kick">BEM-VINDO</span>
        <h1>Olá. Eu sou o Clipy.</h1>
        <p>Vou juntar uma equipa de agentes à tua volta. Trabalham no teu computador, com as tuas contas, e mostram-te o que estão a fazer.</p>
        <label className="wel-field">
          <span>Como te chamas?</span>
          <input autoFocus={awake} value={name} onChange={(e) => setName(e.target.value)} placeholder="O teu nome" maxLength={40} />
        </label>
        <button className="btn primary wel-go" disabled={!name.trim()}>Começar</button>
        <p className="wel-note">
          {found.length ? <>Encontrei {found.join(' e ')} neste computador.</> : <>Não encontrei o Claude Code nem o OpenCode. Podes instalar depois; o Clipy explica como.</>}
        </p>
        {error && <p className="hint warn">{error}</p>}
      </form>
    </div>
  );
}
