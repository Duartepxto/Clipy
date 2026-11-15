import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Agent, Item } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { startCall } from '../call.ts';
import { api, closeFocus, loadThread, sendMessage, setColW, setThread, useStore } from '../store.ts';
import { ToolRail } from '../agent/Tools.tsx';
import { CallBar, CallView } from './Call.tsx';
import { Composer } from './Composer.tsx';
import { ChatMenu, OtherActivity, ThreadPicker } from './Threads.tsx';
import { Approval, ArtifactCard, Question, AssistantText, group, Handoff, Notice, ProposalCard, Thinking, ToolGroup, TurnMeta, UserMsg } from './Items.tsx';

const EMPTY: Item[] = [];
const STATE_TEXT: Record<string, string> = { idle: 'livre', work: 'a trabalhar', talk: 'a responder', ask: 'precisa de ti', sleep: 'a dormir', happy: 'terminou', stalled: 'parado' };

const STARTERS: Record<string, string[]> = {
  central: ['Cria-me uma equipa para lançar um site', 'O que é que cada agente está a fazer?', 'Porque é que o último trabalho falhou?'],
  default: ['O que consegues fazer?', 'Mostra-me o que está na tua pasta', 'Faz um resumo do que fizeste hoje'],
};

export function ChatColumn({ agent }: { agent: Agent }) {
  const threadId = useStore((s) => s.ui.thread[agent.id] ?? null);
  const items = useStore((s) => (threadId ? s.items[threadId] : undefined)) || EMPTY;
  const live = useStore((s) => s.live[agent.id]);
  const threads = useStore((s) => s.threads);
  const mine = useMemo(() => threads.filter((t) => t.agentId === agent.id).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt), [threads, agent.id]);
  const thread = mine.find((t) => t.id === threadId);
  const team = useStore((s) => s.teams.find((t) => t.id === agent.teamId));
  const running = !!threadId && !!live?.runningThreads.includes(threadId);
  const [list, setList] = useState(false);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  useEffect(() => { setList(false); setMenu(false); setRenaming(false); }, [agent.id]);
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
  const call = useStore((s) => s.call);
  const mine2 = call?.agentId === agent.id;
  const [chatOn, setChatOn] = useState(false); // numa chamada: ver a conversa em vez do ecrã de voz
  useEffect(() => { if (!mine2) setChatOn(false); }, [mine2]);

  return (
    <aside className="column" aria-label={`Conversa com ${agent.name}`}>
      <header className="col-head chat-head" style={{ ['--c' as string]: agent.color }}>
        <div className="ch-top">
          <div className="ch-id">
            <div className="ch-name">
              <b>{agent.name}</b>
              {(agent.central || team?.chiefId === agent.id) && <Icon name="crown" size={13} className="ch-crown" />}
              {(st === 'work' || st === 'talk') && <span className="wdots" aria-hidden="true"><i /><i /><i /></span>}
            </div>
            <span className="ch-sub">
              {agent.central ? 'Agente central' : `${team?.chiefId === agent.id ? 'Chief · ' : ''}${team?.name || agent.role}`}
              <em className={st}> · {live?.label || STATE_TEXT[st]}</em>
            </span>
          </div>
          <button className={`icon-btn call-start ${mine2 ? 'live' : ''}`} title={mine2 ? 'Voltar à chamada' : `Ligar a ${agent.name} (falar)`} onClick={() => (mine2 ? setChatOn(false) : startCall(agent.id))} disabled={!!call && !mine2}><Icon name="call" size={15} /></button>
          <button className="icon-btn" title={wide ? 'Chat mais pequeno' : 'Chat maior'} onClick={() => setColW(wide ? 420 : 780)}><Icon name={wide ? 'zoomOut' : 'fit'} size={15} /></button>
          <button className={`icon-btn ${menu ? 'on' : ''}`} title="Mais" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><Icon name="dots" size={15} /></button>
          <button className="icon-btn" title="Fechar" onClick={closeFocus}><Icon name="x" size={15} /></button>
          {menu && <ChatMenu agent={agent} thread={thread} running={running} onRename={() => setRenaming(true)} onClose={() => setMenu(false)} />}
        </div>
        <div className="ch-bar">
          <ToolRail agent={agent} />
          <span className="grow" />
          {renaming && thread ? (
            <form className="thread-rename" onSubmit={(e) => { e.preventDefault(); const v = (new FormData(e.currentTarget).get('t') as string).trim(); if (v) void api('PATCH', `/api/threads/${thread.id}`, { title: v }); setRenaming(false); }}>
              <input name="t" defaultValue={thread.title} autoFocus maxLength={80} onBlur={(e) => e.currentTarget.form?.requestSubmit()} onKeyDown={(e) => { if (e.key === 'Escape') setRenaming(false); }} />
            </form>
          ) : (
            <button className={`thread-chip ${list ? 'on' : ''}`} onClick={() => setList((v) => !v)} title="Conversas" onDoubleClick={() => thread && setRenaming(true)}>
              {thread?.pinned ? <Icon name="pin" size={12} /> : <Icon name="chat" size={13} />}<span className="lbl">{thread ? thread.title : 'Nova conversa'}</span>
              {mine.length > 1 && <em className="tc-n">{mine.length}</em>}<Icon name="chevDown" size={12} />
            </button>
          )}
          <button className="icon-btn" title="Nova conversa" onClick={() => { setThread(agent.id, null); setList(false); }}><Icon name="plus" size={15} /></button>
        </div>
        {list && <ThreadPicker agent={agent} threadId={threadId} mine={mine} onClose={() => setList(false)} />}
        <OtherActivity agent={agent} threadId={threadId} mine={mine} />
      </header>

      {mine2 && !chatOn && <CallView agent={agent} onChat={() => setChatOn(true)} />}
      <div className="col-body" hidden={mine2 && !chatOn} ref={scroller} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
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
            case 'question': return <Question key={it.id} item={it} threadId={threadId!} agent={agent} />;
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

      {mine2 && chatOn && <CallBar agent={agent} onCall={() => setChatOn(false)} />}
      <div hidden={mine2 && !chatOn} className="call-hide"><Composer agent={agent} threadId={threadId} running={running} /></div>
    </aside>
  );
}

