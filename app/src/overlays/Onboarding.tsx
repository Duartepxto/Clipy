import { useState } from 'react';
import { Icon } from '../ui/Icon.tsx';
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
  const [step, setStep] = useState<'name' | 'start'>('name');
  const [template, setTemplate] = useState<'starter' | 'none'>('starter');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const installed = engines.filter((e) => e.installed);
  // prefere uma engine que já tenha sessão iniciada; senão a primeira instalada
  const auto: EngineId = (installed.find((e) => e.signedIn) || installed.find((e) => e.id === 'claude') || installed[0])?.id || 'claude';
  const [picked, setPicked] = useState<EngineId | null>(null);
  const engine = picked && installed.some((e) => e.id === picked) ? picked : auto;
  const found = installed.map((e) => e.name);

  const finish = async () => {
    try { await api('POST', '/api/onboard', { name: name.trim(), engine, template }); }
    catch (e) { setError((e as Error).message); setStarted(false); }
  };
  const go = () => { if (step === 'name') { if (name.trim()) setStep('start'); } else setStarted(true); };
  const recheck = async () => { setChecking(true); try { await api('POST', '/api/engines/refresh'); } finally { setChecking(false); } };

  if (started) return <div className="splash in-onb"><Opening minMs={3200} still={reduce} onDone={() => void finish()} /></div>;

  return (
    <div className={`welcome ${awake ? 'awake' : ''}`}>
      <div className="wel-art"><IntroCanvas frac={0.7} cy={0.5} maxH={430} still={reduce} onFormed={() => setAwake(true)} /></div>
      <form className="wel-copy" onSubmit={(e) => { e.preventDefault(); go(); }}>
        {step === 'name' ? <>
          <span className="wel-kick">Welcome</span>
          <h1>Hi. I’m Clipy.</h1>
          <p>I’ll gather a team of agents around you. They work on your computer, with your accounts, and show you what they’re doing.</p>
          <label className="wel-field">
            <span>What should I call you?</span>
            <input autoFocus={awake} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={40} />
          </label>
          <button className="btn primary wel-go" disabled={!name.trim()}>Continue</button>
          <WorkspaceLink compact />
          <WorkspaceSync compact />
        </> : <>
          <span className="wel-kick">2 OF 2</span>
          <h1>Nice to meet you, {name.trim().split(' ')[0]}.</h1>
          <p>Agents think with an AI engine already on this computer. Pick one, and how to start.</p>
          <div className="wel-engines" role="radiogroup" aria-label="Engine">
            {engines.map((e) => {
              const st = !e.installed ? 'missing' : e.signedIn === false ? 'signin' : 'ready';
              return (
                <button type="button" key={e.id} role="radio" aria-checked={engine === e.id && e.installed} disabled={!e.installed} className={`wel-eng ${st} ${engine === e.id && e.installed ? 'on' : ''}`} onClick={() => setPicked(e.id)}>
                  <b>{e.name}</b>
                  <span>{st === 'ready' ? `Ready${e.version ? ` · ${e.version}` : ''}` : st === 'signin' ? 'Installed, not signed in' : 'Not installed'}</span>
                </button>
              );
            })}
          </div>
          {engines.find((e) => e.id === engine)?.signedIn === false && <p className="wel-note warn">{engines.find((e) => e.id === engine)?.signInHint}</p>}
          {!found.length && <p className="wel-note warn">No engine found. Install Claude Code (claude.com/claude-code), Codex or OpenCode, then check again. You can also continue and set it up later.</p>}
          <button type="button" className="btn sm ghost wel-recheck" disabled={checking} onClick={() => void recheck()}><Icon name="retry" size={13} />{checking ? 'Checking…' : 'Check again'}</button>
          <div className="wel-start" role="radiogroup" aria-label="How to start">
            <button type="button" role="radio" aria-checked={template === 'starter'} className={template === 'starter' ? 'on' : ''} onClick={() => setTemplate('starter')}>
              <b>A starter team</b><span>Engineering, research and a personal assistant, ready to go.</span>
            </button>
            <button type="button" role="radio" aria-checked={template === 'none'} className={template === 'none' ? 'on' : ''} onClick={() => setTemplate('none')}>
              <b>Just Clipy</b><span>Start empty and ask Clipy for the agents you need.</span>
            </button>
          </div>
          <div className="wel-actions">
            <button type="button" className="btn ghost" onClick={() => setStep('name')}>Back</button>
            <button className="btn primary wel-go">Start</button>
          </div>
        </>}
        {error && <p className="hint warn">{error}</p>}
      </form>
    </div>
  );
}
