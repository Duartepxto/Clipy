import { useState } from 'react';
import type { EngineId } from '../../../shared/types.ts';
import { IntroCanvas } from '../ui/IntroCanvas.tsx';
import { api, useStore } from '../store.ts';
import { WorkspaceLink } from './WorkspaceLink.tsx';
import { WorkspaceSync } from './WorkspaceSync.tsx';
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
        <span className="wel-kick">WELCOME</span>
        <h1>Hi. I’m Clipy.</h1>
        <p>I’ll gather a team of agents around you. They work on your computer, with your accounts, and show you what they’re doing.</p>
        <label className="wel-field">
          <span>What should I call you?</span>
          <input autoFocus={awake} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={40} />
        </label>
        <button className="btn primary wel-go" disabled={!name.trim()}>Start</button>
        <p className="wel-note">
          {found.length ? <>Found {found.join(' and ')} on this computer.</> : <>Couldn’t find Claude Code, OpenCode or Codex. You can install them later; Clipy shows you how.</>}
        </p>
        <WorkspaceLink compact />
        <WorkspaceSync compact />
        {error && <p className="hint warn">{error}</p>}
      </form>
    </div>
  );
}
