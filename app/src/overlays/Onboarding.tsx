import { useState } from 'react';
import type { EngineId } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, useStore } from '../store.ts';
import { Intro } from './Tour.tsx';

const STEPS = ['Olá', 'Engines', 'Equipa'];

export function Onboarding() {
  const engines = useStore((s) => s.engines);
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const installed = engines.filter((e) => e.installed);
  const [engine, setEngine] = useState<EngineId>(installed.find((e) => e.id === 'claude') ? 'claude' : installed[0]?.id || 'claude');
  const [template, setTemplate] = useState<'starter' | 'none'>('starter');
  const [busy, setBusy] = useState(false);
  const [intro, setIntro] = useState(true);
  const finish = async () => {
    setBusy(true);
    try { await api('POST', '/api/onboard', { name: name.trim(), engine, template }); } finally { setBusy(false); }
  };
  if (intro) return <Intro onDone={() => setIntro(false)} />;
  return (
    <div className="onboard">
      <div className="onb-card">
        <div className="onb-top">
          <img src="./favicon.svg" alt="" width={22} />
          <div className="onb-steps">{STEPS.map((s, i) => <i key={s} className={i <= step ? 'on' : ''} />)}</div>
          <span className="onb-count">{step + 1}/{STEPS.length}</span>
        </div>
        <div className="onb-hero"><Face shape="clip" color="#e6e8eb" size={170} state={step === 2 ? 'happy' : step === 1 ? 'work' : 'idle'} assemble /></div>

        {step === 0 && (
          <div className="onb-body">
            <h1>Olá. Eu sou o Clipy.</h1>
            <p>Vou juntar uma equipa de agentes à tua volta. Eles trabalham no teu computador, com as tuas contas, e mostram-te o que fazem.</p>
            <label className="field"><span>Como te chamas?</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && setStep(1)} placeholder="O teu nome" /></label>
          </div>
        )}

        {step === 1 && (
          <div className="onb-body">
            <h1>Com que pensam os teus agentes?</h1>
            <p>O Clipy usa as CLIs de agentes que já tens. Cada agente pode usar uma diferente — isto é só a escolha inicial.</p>
            <div className="engines">
              {engines.map((e) => (
                <button key={e.id} className={`engine ${engine === e.id ? 'on' : ''} ${e.installed ? '' : 'missing'}`} onClick={() => e.installed && setEngine(e.id)}>
                  <span className="engine-ic"><Icon name={e.id === 'claude' ? 'sparkle' : 'terminal'} size={18} /></span>
                  <span className="engine-txt"><b>{e.name}</b><span>{e.installed ? `instalado · v${e.version}` : 'não encontrado neste computador'}</span></span>
                  {e.installed && engine === e.id && <Icon name="check" size={16} className="ok" />}
                </button>
              ))}
            </div>
            {!installed.length && <p className="hint warn">Não encontrei nenhuma engine. Instala o Claude Code (<code>npm i -g @anthropic-ai/claude-code</code>) ou o OpenCode (<code>npm i -g opencode-ai</code>) e volta a abrir o Clipy.</p>}
            <p className="hint">{engines.find((e) => e.id === engine)?.signInHint}</p>
          </div>
        )}

        {step === 2 && (
          <div className="onb-body">
            <h1>Por onde começamos?</h1>
            <div className="templates">
              <button className={template === 'starter' ? 'on' : ''} onClick={() => setTemplate('starter')}>
                <div className="tpl-faces">
                  <Face shape="laptop" color="#ff8a5c" size={44} /><Face shape="lens" color="#7db4ff" size={44} /><Face shape="mail" color="#c6e86b" size={44} />
                </div>
                <b>Equipa inicial</b>
                <span>Engineering (Max, Iris), Research (Nova, Memo) e Personal (Mila). Podes mudar tudo depois.</span>
              </button>
              <button className={template === 'none' ? 'on' : ''} onClick={() => setTemplate('none')}>
                <div className="tpl-faces"><Face shape="clip" color="#e6e8eb" size={44} /></div>
                <b>Só o Clipy</b>
                <span>Começas comigo e pedes-me os agentes de que precisas.</span>
              </button>
            </div>
          </div>
        )}

        <div className="onb-foot">
          {step > 0 ? <button className="btn ghost" onClick={() => setStep(step - 1)}>Voltar</button> : <span />}
          {step < 2
            ? <button className="btn primary" disabled={step === 0 && !name.trim()} onClick={() => setStep(step + 1)}>Continuar</button>
            : <button className="btn primary" disabled={busy} onClick={() => void finish()}>{busy ? 'A preparar…' : 'Abrir o mapa'}</button>}
        </div>
      </div>
    </div>
  );
}
