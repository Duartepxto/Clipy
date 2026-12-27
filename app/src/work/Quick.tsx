// A barra rápida: abre por cima de qualquer app com um atalho, fala com um agente e mostra só o
// que interessa agora. Fecha com Esc e devolve-te ao que estavas a fazer.
import { useCallback, useEffect, useRef, useState } from 'react';
import { desktop } from '../bridge.ts';
import { Markdown } from '../chat/Markdown.tsx';
import { sendMessage, setThread, useStore } from '../store.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Ask, usePending } from './Work.tsx';

const KEEP = 10 * 60_000; // a última resposta continua lá se voltares em pouco tempo
type Sent = { agentId: string; threadId: string | null; text: string; at: number };

export function QuickBar() {
  const agents = useStore((s) => s.agents);
  const live = useStore((s) => s.live);
  const onboarded = useStore((s) => s.profile.onboarded);
  const connected = useStore((s) => s.connected);
  const [phase, setPhase] = useState<'in' | 'out' | 'gone'>('in');
  const [to, setTo] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sent, setSent] = useState<Sent | null>(null);
  const [err, setErr] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const { list, decide } = usePending();
  const a = agents.find((x) => x.id === to) || agents.find((x) => x.central) || agents[0];

  // sai a animar; só depois de a página estar vazia é que a janela se esconde, para não piscar ao voltar
  const leave = useCallback(() => setPhase((p) => (p === 'in' ? 'out' : p)), []);
  useEffect(() => {
    if (phase !== 'out') return;
    const t = setTimeout(() => setPhase('gone'), 150);
    return () => clearTimeout(t);
  }, [phase]);
  useEffect(() => {
    if (phase !== 'gone') return;
    let r = requestAnimationFrame(() => { r = requestAnimationFrame(() => void desktop?.quickHide()); });
    return () => cancelAnimationFrame(r);
  }, [phase]);
  useEffect(() => {
    const enter = () => {
      setPhase('in'); setErr('');
      setSent((s) => (s && Date.now() - s.at < KEEP ? s : null));
      requestAnimationFrame(() => input.current?.focus());
    };
    const offs = [desktop?.on('quickEnter', enter), desktop?.on('quickLeave', leave)];
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') leave(); };
    window.addEventListener('keydown', esc);
    return () => { offs.forEach((off) => off?.()); window.removeEventListener('keydown', esc); };
  }, [leave]);

  // a resposta aparece aqui mesmo, à medida que é escrita
  const items = useStore((s) => (sent?.threadId ? s.items[sent.threadId] : undefined));
  const running = !!sent && (!sent.threadId || !!live[sent.agentId]?.runningThreads.includes(sent.threadId));
  const from = items ? items.map((x) => x.kind).lastIndexOf('user') : -1;
  const tail = items && from >= 0 ? items.slice(from + 1) : [];
  const said = [...tail].reverse().find((x) => x.kind === 'text');
  const reply = said?.kind === 'text' ? said.text : '';
  const who = sent && agents.find((x) => x.id === sent.agentId);

  if (phase === 'gone' || !a) return null;
  const open = (agentId: string, threadId?: string | null, call?: boolean) => { setPhase('gone'); void desktop?.quickOpen({ agentId, threadId, call }); };
  if (!onboarded) return (
    <div className="quick-stage"><div className={`quick ${phase}`}><div className="quick-in"><p>Finish setting up Clipy to use the quick bar.</p><button className="btn sm primary" onClick={() => open(a.id)}>Open Clipy</button></div></div></div>
  );

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    const same = sent?.agentId === a.id ? sent.threadId : null;
    setText(''); setErr('');
    setSent({ agentId: a.id, threadId: same, text: t, at: Date.now() });
    setThread(a.id, same);
    try {
      const threadId = await sendMessage(a.id, t);
      setSent({ agentId: a.id, threadId, text: t, at: Date.now() });
    } catch (e) { setSent(null); setText(t); setErr((e as Error).message || 'That didn’t send. Try again.'); }
  };
  const next = (d: number) => { setTo(agents[(agents.findIndex((x) => x.id === a.id) + d + agents.length) % agents.length].id); };
  const busy = agents.filter((x) => live[x.id]?.runningThreads.length && !live[x.id]?.pending && x.id !== (running ? sent?.agentId : null));
  return (
    <div className="quick-stage" onPointerDown={(e) => { if (e.target === e.currentTarget) leave(); }}>
      <div className={`quick ${phase}`} role="dialog" aria-label="Quick bar" style={{ ['--c' as string]: a.color }}>
        <div className="quick-in">
          <button className="quick-who" key={a.id} title="Next agent (Tab)" aria-label={`Talking to ${a.name}. Next agent`} onClick={() => { next(1); input.current?.focus(); }}>
            <Face shape={a.shape} color={a.color} size={52} state={text ? 'talk' : live[a.id]?.state || 'idle'} />
          </button>
          <input ref={input} autoFocus value={text} placeholder={sent?.agentId === a.id ? `Reply to ${a.name}` : `Ask ${a.name} anything`} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') void send(); if (e.key === 'Tab') { e.preventDefault(); next(e.shiftKey ? -1 : 1); } }} />
          {text.trim()
            ? <button className="quick-send" key="send" aria-label="Send" onClick={() => void send()}><Icon name="arrowUp" size={17} stroke={2.2} /></button>
            : <button className="icon-btn" key="call" title={`Call ${a.name}`} aria-label={`Call ${a.name}`} onClick={() => open(a.id, null, true)}><Icon name="call" size={17} /></button>}
        </div>
        <div className="quick-body">
          {err && <p className="ask-err" role="alert">{err}</p>}
          {!connected && <p className="ask-err" role="alert">Lost connection to Clipy. Trying again…</p>}
          {sent && who && (
            <section className="quick-reply" style={{ ['--c' as string]: who.color }}>
              <em>{sent.text}</em>
              {reply ? <div className="quick-text" aria-live="polite"><Markdown text={reply} /></div> : <p className="quick-wait">{running ? <><span className="spin" />{live[who.id]?.label || `${who.name} is on it`}</> : 'Open the conversation to see what happened.'}</p>}
              {sent.threadId && <button className="quick-open" onClick={() => open(who.id, sent.threadId)}>Open conversation<Icon name="chevron" size={13} /></button>}
            </section>
          )}
          {list.map((p) => { const x = agents.find((y) => y.id === p.agentId); return x && <Ask key={p.item.id} p={p} agent={x} decide={decide} onOpen={() => open(x.id, p.threadId)} />; })}
          {busy.length > 0 && <div className="quick-b">{busy.map((x) => <button key={x.id} onClick={() => open(x.id, live[x.id]?.runningThreads[0])}><Face shape={x.shape} color={x.color} size={26} state="work" /><b>{x.name}</b><span>{live[x.id]?.label || 'working'}</span></button>)}</div>}
        </div>
        <footer><span><kbd>tab</kbd>Next agent</span><span><kbd>enter</kbd>Send</span><span><kbd>esc</kbd>Close</span></footer>
      </div>
    </div>
  );
}
