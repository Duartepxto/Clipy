// A chamada de voz no telemóvel: ecrã inteiro com a cara do agente, ou uma pílula em cima quando
// estás a ver a conversa.
import { useEffect, useState } from 'react';
import type { FaceState } from '../../shared/types.ts';
import type { CallState } from '../../shared/voice-call.ts';
import { Face } from '../../app/src/ui/Face.tsx';
import { endCall, interruptCall, muteCall, setCallMinimized, useCall, useCallMinimized } from './call.ts';
import { agentOf, open, pendingOf, useStore } from './store.ts';
import { Icon } from './ui.tsx';

const LABEL: Record<CallState, string> = { connecting: 'A ligar…', listening: 'A ouvir', hearing: 'A ouvir-te…', thinking: 'A pensar…', speaking: 'A falar', muted: 'Microfone desligado', error: 'Sem voz' };
const FACE: Record<CallState, FaceState> = { connecting: 'idle', listening: 'idle', hearing: 'happy', thinking: 'work', speaking: 'talk', muted: 'sleep', error: 'stalled' };
const CALL = 'M7 3.8h3l1.3 4-2.1 1.5a11.5 11.5 0 0 0 5.5 5.5l1.5-2.1 4 1.3v3a2 2 0 0 1-2.2 2A15.8 15.8 0 0 1 5 6a2 2 0 0 1 2-2.2z';
const MIC = 'M12 3.5a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3z M6 11.5a6 6 0 0 0 12 0 M12 17.5v3';
const MIC_OFF = 'M4 4l16 16 M9 9v-2.5a3 3 0 0 1 5.6-1.5 M15 10v1.5a3 3 0 0 1-4.4 2.6 M6 11.5a6 6 0 0 0 9 5.2 M12 17.5v3';

function useClock(since?: number) {
  const [, tick] = useState(0);
  useEffect(() => { if (!since) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [since]);
  if (!since) return '';
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function CallLayer() {
  const info = useCall();
  const min = useCallMinimized();
  const agent = useStore((s) => agentOf(s, info?.agentId));
  const ask = useStore((s) => pendingOf(s).find((p) => p.agentId === info?.agentId)?.item);
  const clock = useClock(info?.since);
  if (!info || !agent) return null;
  if (min) {
    return (
      <div className="call-pill" role="status">
        <button className="call-pill-main" onClick={() => setCallMinimized(false)}><i /><b>{agent.name}</b><span>{LABEL[info.state]} · {clock}</span></button>
        <button className="call-pill-end" onClick={endCall} aria-label="Desligar"><Icon d={CALL} size={16} /></button>
      </div>
    );
  }
  const st = info.state;
  return (
    <div className={`call-screen ${st}`} style={{ ['--c' as string]: agent.color }}>
      <div className="call-top"><span>Chamada · {clock}</span><button onClick={() => { setCallMinimized(true); open({ kind: 'chat', key: agent.id }); }}>Ver conversa</button></div>
      <div className="call-stage"><i className="call-ring" /><i className="call-ring r2" /><Face shape={agent.shape} color={agent.color} size={190} state={ask ? 'ask' : FACE[st]} /></div>
      <h2>{agent.name}</h2>
      <div className="call-state" style={{ color: ask ? 'var(--c-amber)' : undefined }}>{ask && st !== 'speaking' ? 'Precisa de ti' : LABEL[st]}{info.detail && st !== 'error' ? ` · ${info.detail}` : ''}</div>
      <div className="call-lines" aria-live="polite">
        {st === 'error' ? <p className="err">{info.detail}</p> : (
          <>
            {info.heard && <p className="you live">“{info.heard}”</p>}
            {ask && <p className="ask">{ask.title}<span>{ask.kind === 'approval' ? 'Diz “sim”, “não” ou “sempre”.' : 'Diz a opção.'}</span></p>}
            {info.line && <p className="agent live">{info.line}</p>}
            {!info.heard && !info.line && !ask && info.log.slice(-3).map((l, i) => <p key={i} className={l.who}>{l.who === 'you' ? `“${l.text}”` : l.text}</p>)}
            {!info.log.length && !info.heard && !info.line && st === 'listening' && <p className="hint">Fala. Quando paras, {agent.name} responde.</p>}
          </>
        )}
      </div>
      <div className="call-bar">
        <button className={`call-btn ${info.muted ? 'on' : ''}`} onClick={muteCall}><Icon d={info.muted ? MIC_OFF : MIC} size={24} /><span>{info.muted ? 'Ligar' : 'Silenciar'}</span></button>
        <button className="call-btn" onClick={interruptCall} disabled={st !== 'speaking'}><Icon d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M9.5 9.5h5v5h-5z" size={24} /><span>Interromper</span></button>
        <button className="call-btn end" onClick={endCall}><Icon d={CALL} size={24} /><span>Desligar</span></button>
      </div>
    </div>
  );
}
