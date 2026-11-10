import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Agent, Item } from '../../../shared/types.ts';
import { pickFiles } from '../bridge.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, closeFocus, loadThread, sendMessage, setColW, setThread, setUi, useStore } from '../store.ts';
import { Approval, ArtifactCard, AssistantText, group, Handoff, Notice, ProposalCard, Thinking, ToolGroup, TurnMeta, UserMsg } from './Items.tsx';

const EMPTY: Item[] = [];

const STARTERS: Record<string, string[]> = {
  central: ['Cria-me uma equipa para lançar um site', 'O que é que cada agente está a fazer?', 'Porque é que o último trabalho falhou?'],
  default: ['O que consegues fazer?', 'Mostra-me o que está na tua pasta', 'Faz um resumo do que fizeste hoje'],
};

export function ChatColumn({ agent }: { agent: Agent }) {
  const threadId = useStore((s) => s.ui.thread[agent.id] ?? null);
  const items = useStore((s) => (threadId ? s.items[threadId] : undefined)) || EMPTY;
  const live = useStore((s) => s.live[agent.id]);
  const threads = useStore((s) => s.threads);
  const mine = useMemo(() => threads.filter((t) => t.agentId === agent.id).sort((a, b) => b.updatedAt - a.updatedAt), [threads, agent.id]);
  const thread = mine.find((t) => t.id === threadId);
  const running = !!threadId && !!live?.runningThreads.includes(threadId);
  const [list, setList] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => { if (threadId) void loadThread(threadId); }, [threadId]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [items, running]);

  const blocks = useMemo(() => group(items), [items]);
  const lastUser = [...items].reverse().find((i) => i.kind === 'user');
  const streamingText = items.some((i) => (i.kind === 'text' || i.kind === 'thinking') && i.streaming);
  const st = live?.state || 'idle';
  const toolSteps = useStore((s) => s.settings.toolSteps);
  const wide = useStore((s) => s.ui.colW) > 600;

  return (
    <aside className="column" aria-label={`Conversa com ${agent.name}`}>
      <header className="col-head">
        <Face shape={agent.shape} color={agent.color} size={38} state={st} />
        <div className="col-title">
          <button className="thread-pick" onClick={() => setList((v) => !v)} title="Conversas">
            <b>{agent.name}</b>
            <span>{thread ? thread.title : 'Nova conversa'}</span>
            <Icon name="chevDown" size={13} />
          </button>
        </div>
        <button className="icon-btn" title={wide ? 'Chat mais pequeno' : 'Chat maior'} onClick={() => setColW(wide ? 420 : 780)}><Icon name={wide ? 'zoomOut' : 'fit'} size={15} /></button>
        <button className="icon-btn" title="Nova conversa" onClick={() => { setThread(agent.id, null); setList(false); }}><Icon name="plus" size={15} /></button>
        <button className="icon-btn" title="Fechar" onClick={closeFocus}><Icon name="x" size={15} /></button>
        {list && (
          <div className="thread-list" onMouseLeave={() => setList(false)}>
            <button className={!threadId ? 'on' : ''} onClick={() => { setThread(agent.id, null); setList(false); }}><Icon name="plus" size={13} /> Nova conversa</button>
            {mine.map((t) => (
              <button key={t.id} className={t.id === threadId ? 'on' : ''} onClick={() => { setThread(agent.id, t.id); setList(false); }}>
                <span className="tl-title">{t.title}</span>
                <span className="tl-meta">{t.origin?.kind === 'routine' ? 'rotina · ' : t.origin?.kind === 'agent' ? 'de um colega · ' : ''}{ago(t.updatedAt)}</span>
              </button>
            ))}
          </div>
        )}
      </header>

      <div className="col-body" ref={scroller} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {!items.length && (
          <div className="empty-chat">
            <Face shape={agent.shape} color={agent.color} size={96} state={st} />
            <h3>{agent.central ? `Olá! Sou o ${agent.name}.` : `Fala com ${agent.name}`}</h3>
            <p>{agent.central ? 'Organizo a tua equipa. Pede-me agentes novos, pergunta o que se passa, ou dá-me trabalho.' : agent.tagline || agent.role}</p>
            <div className="starters">
              {(agent.central ? STARTERS.central : STARTERS.default).map((s) => <button key={s} onClick={() => void sendMessage(agent.id, s)}>{s}</button>)}
            </div>
          </div>
        )}
        {blocks.map((b) => {
          if (b.kind === 'tools') return toolSteps === 'hidden' && !b.items.some((t) => t.status === 'running') ? null : <ToolGroup key={b.id} items={b.items} />;
          const it = b.item;
          switch (it.kind) {
            case 'user': return <UserMsg key={it.id} text={it.text} from={it.from} files={it.files} onRetry={it === lastUser && !running ? () => void sendMessage(agent.id, it.text, it.files) : undefined} />;
            case 'text': return it.text.trim() ? <AssistantText key={it.id} text={it.text} streaming={it.streaming} /> : null;
            case 'thinking': return it.text.trim() ? <Thinking key={it.id} text={it.text} streaming={it.streaming} /> : null;
            case 'approval': return <Approval key={it.id} item={it} threadId={threadId!} agent={agent} />;
            case 'artifact': return <ArtifactCard key={it.id} id={it.artifactId} agent={agent} />;
            case 'proposal': return <ProposalCard key={it.id} id={it.proposalId} />;
            case 'handoff': return <Handoff key={it.id} item={it} />;
            case 'notice': return <Notice key={it.id} item={it} />;
            case 'turn': return <TurnMeta key={it.id} item={it} />;
            default: return null;
          }
        })}
        {running && !streamingText && (
          <div className="working">
            <Face shape={agent.shape} color={agent.color} size={30} state={st === 'ask' ? 'ask' : 'work'} />
            <span className="shimmer">{st === 'ask' ? `${agent.name} está à espera da tua resposta` : live?.bubble || 'A trabalhar…'}</span>
          </div>
        )}
      </div>

      <Composer agent={agent} threadId={threadId} running={running} />
    </aside>
  );
}

function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return new Date(t).toLocaleDateString();
}

export function Composer({ agent, threadId, running }: { agent: Agent; threadId: string | null; running: boolean }) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const engines = useStore((s) => s.engines);
  const eng = engines.find((e) => e.id === agent.engine);
  const sendKey = useStore((s) => s.settings.sendKey);
  const model = eng?.models.find((m) => m.id === agent.model)?.name.replace(/\s*\(.*\)/, '') || agent.model;

  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(220, el.scrollHeight) + 'px';
  }, [text]);
  useEffect(() => { ta.current?.focus(); }, [agent.id, threadId]);

  const submit = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true); setErr(null);
    try {
      await sendMessage(agent.id, t, files);
      setText(''); setFiles([]);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <div className="composer-wrap">
      {err && <div className="composer-err">{err}</div>}
      <div className="composer">
        {files.length > 0 && (
          <div className="composer-files">
            {files.map((f) => <span key={f} className="chip">{f.split(/[\\/]/).pop()}<button onClick={() => setFiles((x) => x.filter((y) => y !== f))} aria-label="Remover"><Icon name="x" size={11} /></button></span>)}
          </div>
        )}
        <textarea
          ref={ta}
          rows={1}
          value={text}
          placeholder={running ? `Escreve para ${agent.name} — fica na fila…` : `Responde a ${agent.name}…`}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            const send = sendKey === 'enter' ? !e.shiftKey : e.ctrlKey || e.metaKey;
            if (send) { e.preventDefault(); void submit(); }
          }}
        />
        <div className="composer-bar">
          <button className="icon-btn" title="Anexar ficheiros" onClick={async () => { const f = await pickFiles(); if (f.length) setFiles((x) => [...new Set([...x, ...f])]); }}><Icon name="attach" size={16} /></button>
          <button className="model-chip" title="Mudar na ficha do agente" onClick={() => setUi({ panel: 'engine', stage: null })}>{eng?.name || agent.engine} · {model}</button>
          <span className="grow" />
          {running && <button className="stop-btn" title="Parar" onClick={() => threadId && void api('POST', `/api/threads/${threadId}/stop`)}><Icon name="stop" size={12} stroke={2.4} /></button>}
          <button className="send-btn" disabled={!text.trim() || busy} onClick={() => void submit()} aria-label="Enviar"><Icon name="arrowUp" size={16} stroke={2.2} /></button>
        </div>
      </div>
    </div>
  );
}
