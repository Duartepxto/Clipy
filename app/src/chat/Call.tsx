// A chamada de voz dentro da coluna do chat: a cara do agente grande, o que ouviste e o que ele
// está a dizer, e os botões de silenciar, cortar-lhe a palavra e desligar.
import { useEffect, useState } from 'react';
import type { Agent, FaceState } from '../../../shared/types.ts';
import type { CallState } from '../../../shared/voice-call.ts';
import { endCall, interruptCall, muteCall } from '../call.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { setUi, useStore } from '../store.ts';

const LABEL: Record<CallState, string> = { connecting: 'A ligar…', listening: 'A ouvir', hearing: 'A ouvir-te…', thinking: 'A pensar…', speaking: 'A falar', muted: 'Microfone desligado', error: 'Sem voz' };
const FACE: Record<CallState, FaceState> = { connecting: 'idle', listening: 'idle', hearing: 'happy', thinking: 'work', speaking: 'talk', muted: 'sleep', error: 'stalled' };

export function useCallClock(since: number | undefined) {
  const [, tick] = useState(0);
  useEffect(() => { if (!since) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [since]);
  if (!since) return '';
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** O que a chamada está a pedir-te agora (aprovação ou pergunta), para o escreveres no ecrã. */
function useAsk(agentId: string) {
  return useStore((s) => {
    const tid = s.ui.thread[agentId];
    const items = (tid && s.items[tid]) || [];
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if ((it.kind === 'approval' || it.kind === 'question') && it.status === 'pending') return { kind: it.kind, title: it.title };
    }
    return null;
  });
}

export function CallView({ agent, onChat }: { agent: Agent; onChat: () => void }) {
  const call = useStore((s) => s.call);
  const hasKey = useStore((s) => !!(s.settings.keys?.OPENAI_API_KEY || s.settings.keys?.GROQ_API_KEY));
  const ask = useAsk(agent.id);
  const clock = useCallClock(call?.since);
  if (!call) return null;
  const st = ask && call.state === 'thinking' ? 'listening' : call.state;
  const label = ask && call.state !== 'speaking' ? 'Precisa de ti' : LABEL[call.state];
  return (
    <div className={`call ${st}`} style={{ ['--c' as string]: agent.color }}>
      <div className="call-top"><span className="call-dot" /><span>Chamada · {clock}</span><span className="grow" /><button className="btn sm ghost" onClick={onChat}><Icon name="chat" size={13} />Ver conversa</button></div>
      <div className="call-stage">
        <i className="call-ring" /><i className="call-ring r2" />
        <Face id={agent.id} shape={agent.shape} color={agent.color} size={176} state={ask ? 'ask' : FACE[call.state]} />
      </div>
      <h3 className="call-name">{agent.name}</h3>
      <div className="call-state" style={{ color: ask ? 'var(--c-amber)' : undefined }}>{label}{call.detail && call.state !== 'error' ? <em> · {call.detail}</em> : null}</div>
      <div className="call-lines" aria-live="polite">
        {call.state === 'error' ? (
          <div className="call-err"><p>{call.detail}</p>{!hasKey && /chave|OpenAI|reconhec/i.test(call.detail || '') && <button className="btn sm" onClick={() => { endCall(); setUi({ settings: true, settingsTab: 'chaves' }); }}>Abrir as chaves</button>}</div>
        ) : (
          <>
            {call.heard && <p className="you live">“{call.heard}”</p>}
            {ask && <p className="ask">{ask.title}<span>{ask.kind === 'approval' ? 'Diz “sim”, “não” ou “sempre”.' : 'Diz a opção.'}</span></p>}
            {call.line && <p className="agent live">{call.line}</p>}
            {!call.heard && !call.line && !ask && call.log.slice(-3).map((l, i) => <p key={i} className={l.who}>{l.who === 'you' ? '“' + l.text + '”' : l.text}</p>)}
            {!call.log.length && !call.heard && !call.line && call.state === 'listening' && <p className="hint">Fala. Quando paras, o {agent.name} responde.</p>}
          </>
        )}
      </div>
      <div className="call-bar">
        <button className={`call-btn ${call.muted ? 'on' : ''}`} onClick={muteCall} aria-pressed={call.muted} title={call.muted ? 'Ligar o microfone' : 'Silenciar'}><Icon name={call.muted ? 'micOff' : 'mic'} size={20} /><span>{call.muted ? 'Ligar' : 'Silenciar'}</span></button>
        <button className="call-btn" onClick={() => interruptCall()} disabled={call.state !== 'speaking'} title="Cortar-lhe a palavra"><Icon name="stopCircle" size={20} /><span>Interromper</span></button>
        <button className="call-btn end" onClick={endCall} title="Desligar"><Icon name="call" size={20} /><span>Desligar</span></button>
      </div>
      <p className="call-how">{call.how === 'native' ? 'Reconhecimento de voz do Android' : call.how === 'browser' ? 'Reconhecimento de voz do sistema' : call.how === 'cloud' ? 'Voz transcrita com a tua chave (OpenAI ou Groq)' : ''}</p>
    </div>
  );
}

/** A chamada quando estás a ver a conversa: uma barra pequena por cima da caixa de escrever. */
export function CallBar({ agent, onCall }: { agent: Agent; onCall: () => void }) {
  const call = useStore((s) => s.call);
  const clock = useCallClock(call?.since);
  if (!call) return null;
  return (
    <div className={`callbar ${call.state}`}>
      <button className="callbar-main" onClick={onCall}><span className="call-dot" /><b>{agent.name}</b><em>{LABEL[call.state]} · {clock}</em></button>
      <button className="icon-btn" onClick={muteCall} title={call.muted ? 'Ligar o microfone' : 'Silenciar'}><Icon name={call.muted ? 'micOff' : 'mic'} size={15} /></button>
      <button className="icon-btn danger" onClick={endCall} title="Desligar"><Icon name="call" size={15} /></button>
    </div>
  );
}
