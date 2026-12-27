import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { conversationItems } from '../../../shared/conversationItems.ts';
import type { Agent, Item } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { startCall } from '../call.ts';
import { api, closeFocus, loadThread, sendMessage, setColW, setThread, useStore } from '../store.ts';
import { ToolRail } from '../agent/Tools.tsx';
import { CallBar, CallView } from './Call.tsx';
import { Composer } from './Composer.tsx';
import { ChatMenu, OtherActivity, ThreadPicker } from './Threads.tsx';
import { Approval, ArtifactCard, CheckpointRow, Question, AssistantText, group, Handoff, Notice, ProposalCard, AppCard, Thinking, ToolGroup, TurnMeta, UserMsg } from './Items.tsx';

const EMPTY: Item[] = [];
const STATE_TEXT: Record<string, string> = { idle: 'free', work: 'working', talk: 'replying', ask: 'needs you', sleep: 'asleep', happy: 'done', stalled: 'stuck' };

const STARTERS: Record<string, string[]> = {
  central: ['Build me a team to launch a website', 'What is each agent doing?', 'Why did the last job fail?'],
  default: ['What can you do?', 'Show me what’s in your folder', 'Summarise what you did today'],
};

export function ChatColumn({ agent }: { agent: Agent }) {
  const threadId = useStore((s) => s.ui.thread[agent.id] ?? null);
  const rawItems = useStore((s) => (threadId ? s.items[threadId] : undefined)) || EMPTY;
  const items = useMemo(() => conversationItems(rawItems), [rawItems]);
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

  const queued = useMemo(() => items.filter((item): item is Extract<Item, { kind: 'user' }> => item.kind === 'user' && !!item.queued), [items]);
  const transcript = useMemo(() => items.filter((item) => item.kind !== 'user' || (!item.queued && !item.cancelled)), [items]);
  const blocks = useMemo(() => group(transcript), [transcript]);
  const lastUser = [...transcript].reverse().find((i) => i.kind === 'user');
  const streamingText = items.some((i) => (i.kind === 'text' || i.kind === 'thinking') && i.streaming);
  // salvaguarda: o mesmo texto do agente duas vezes seguidas (ex.: bloco parcial + final com ids diferentes) mostra-se uma vez
  const repeats = useMemo(() => {
    const dup = new Set<string>();
    let prev: Item | null = null;
    for (const i of items) {
      if (i.kind === 'text' && prev?.kind === 'text' && prev.text.trim() === i.text.trim()) dup.add(i.id);
      if (i.kind === 'text' || i.kind === 'user') prev = i;
    }
    return (i: Item) => dup.has(i.id);
  }, [items]);
  // o balão do mapa repete a 1.ª frase da resposta; na conversa a resposta já está escrita por cima
  const lastText = [...items].reverse().find((i) => i.kind === 'text');
  const bubbleIsText = !!live?.bubble && lastText?.kind === 'text' && lastText.text.replace(/\s+/g, ' ').includes(live.bubble.replace(/…$/, '').trim());
  const st = live?.state || 'idle';
  const workingLabel = st === 'ask' ? `${agent.name} is waiting for your answer` : (!bubbleIsText && live?.bubble) || 'Working…';
  const toolSteps = useStore((s) => s.settings.toolSteps);
  const wide = useStore((s) => s.ui.colW) > 600;
  const call = useStore((s) => s.call);
  const mine2 = call?.agentId === agent.id;
  const [chatOn, setChatOn] = useState(false); // numa chamada: ver a conversa em vez do ecrã de voz
  useEffect(() => { if (!mine2) setChatOn(false); }, [mine2]);

  return (
    <aside className="column" aria-label={`Conversation with ${agent.name}`}>
      <header className="col-head chat-head" style={{ ['--c' as string]: agent.color }}>
        <div className="ch-top">
          <div className="ch-id">
            <div className="ch-name">
              <b>{agent.name}</b>
              {(agent.central || team?.chiefId === agent.id) && <Icon name="crown" size={13} className="ch-crown" />}
              {(st === 'work' || st === 'talk') && <span className="wdots" aria-hidden="true"><i /><i /><i /></span>}
            </div>
            <span className="ch-sub">
              {agent.central ? 'Central agent' : `${team?.chiefId === agent.id ? 'Chief · ' : ''}${team?.name || agent.role}`}
              <em className={st}> · {live?.label || STATE_TEXT[st]}</em>
            </span>
          </div>
          <button className={`icon-btn call-start ${mine2 ? 'live' : ''}`} title={mine2 ? 'Back to the call' : `Call ${agent.name} (voice)`} onClick={() => (mine2 ? setChatOn(false) : startCall(agent.id))} disabled={!!call && !mine2}><Icon name="call" size={15} /></button>
          <button className="icon-btn" title={wide ? 'Narrower chat' : 'Wider chat'} onClick={() => setColW(wide ? 520 : 780)}><Icon name={wide ? 'zoomOut' : 'fit'} size={15} /></button>
          <button className={`icon-btn ${menu ? 'on' : ''}`} title="More" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><Icon name="dots" size={15} /></button>
          <button className="icon-btn" title="Close" onClick={closeFocus}><Icon name="x" size={15} /></button>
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
            <button className={`thread-chip ${list ? 'on' : ''}`} onClick={() => setList((v) => !v)} title="Conversations" onDoubleClick={() => thread && setRenaming(true)}>
              {thread?.pinned ? <Icon name="pin" size={12} /> : <Icon name="chat" size={13} />}<span className="lbl">{thread ? thread.title : 'New conversation'}</span>
              {mine.length > 1 && <em className="tc-n">{mine.length}</em>}<Icon name="chevDown" size={12} />
            </button>
          )}
          <button className="icon-btn" title="New conversation" onClick={() => { setThread(agent.id, null); setList(false); }}><Icon name="plus" size={15} /></button>
        </div>
        {list && <ThreadPicker agent={agent} threadId={threadId} mine={mine} onClose={() => setList(false)} />}
        <OtherActivity agent={agent} threadId={threadId} mine={mine} />
      </header>

      {mine2 && !chatOn && <CallView agent={agent} onChat={() => setChatOn(true)} />}
      <div className="col-body" hidden={mine2 && !chatOn} ref={scroller} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {!items.length && (
          <div className="empty-chat">
            <Face shape={agent.shape} color={agent.color} size={124} state={st} />
            <h3>{agent.central ? `Hi! I’m ${agent.name}.` : `Talk to ${agent.name}`}</h3>
            <p>{agent.central ? 'I run your team. Ask me for new agents, ask what’s going on, or give me work.' : agent.tagline || agent.role}</p>
            <div className="starters">
              {(agent.central ? STARTERS.central : STARTERS.default).map((s) => <button key={s} onClick={() => void sendMessage(agent.id, s)}>{s}</button>)}
            </div>
          </div>
        )}
        {blocks.map((b) => {
          if (b.kind === 'tools') return toolSteps === 'hidden' && !b.items.some((t) => t.status === 'running') ? null : <ToolGroup key={b.id} items={b.items} />;
          const it = b.item;
          switch (it.kind) {
            case 'user': return <UserMsg key={it.id} text={it.text} from={it.from} files={it.files} mark={it.side ? 'asked on the side' : it.steered ? 'sent while working' : undefined} side={it.side}
              onRetry={it === lastUser && !running && !it.queued && !it.side ? () => void sendMessage(agent.id, it.text, it.files) : undefined} />;
            case 'text': return it.text.trim() && !repeats(it) ? <AssistantText key={it.id} text={it.text} streaming={it.streaming} side={it.side} /> : null;
            case 'thinking': return it.text.trim() ? <Thinking key={it.id} text={it.text} streaming={it.streaming} /> : null;
            case 'approval': return <Approval key={it.id} item={it} threadId={threadId!} agent={agent} />;
            case 'question': return <Question key={it.id} item={it} threadId={threadId!} agent={agent} />;
            case 'artifact': return <ArtifactCard key={it.id} id={it.artifactId} agent={agent} />;
            case 'proposal': return <ProposalCard key={it.id} id={it.proposalId} />;
            case 'app': return <AppCard key={it.id} item={it} threadId={threadId!} />;
            case 'handoff': return <Handoff key={it.id} item={it} />;
            case 'notice': return <Notice key={it.id} item={it} />;
            case 'checkpoint': return <CheckpointRow key={it.id} item={it} threadId={threadId!} agent={agent} />;
            case 'turn': return it.side ? null : <TurnMeta key={it.id} item={it} />;
            default: return null;
          }
        })}
        {running && !streamingText && (
          <div className="working">
            <Face shape={agent.shape} color={agent.color} size={30} state={st === 'ask' ? 'ask' : 'work'} />
            <span className="shimmer">{workingLabel}</span>
          </div>
        )}
      </div>

      {mine2 && chatOn && <CallBar agent={agent} onCall={() => setChatOn(false)} />}
      <div hidden={mine2 && !chatOn} className="call-hide"><Composer agent={agent} threadId={threadId} running={running} queued={queued} paused={!!thread?.queuePaused} /></div>
    </aside>
  );
}

