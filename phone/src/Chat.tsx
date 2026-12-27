import { tap } from './motion.ts';
import { useOpenArtifact } from './Shown.tsx';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { conversationItems } from '../../shared/conversationItems.ts';
import type { Agent, Artifact, Item } from '../../shared/types.ts';
import { Face } from '../../app/src/ui/Face.tsx';
import { startCall } from './call.ts';
import { BackBtn, Icon, STATE_TEXT, stateOf } from './ui.tsx';
import {
  agentOf, answerQuestion, call, open, channelOf, decide, decideProposal, keyThread, loadItems, pickThread, sendMessage, stopRun, threadOf, useStore,
} from './store.ts';

const fmtTime = (ts: number) => {
  const d = new Date(ts), n = new Date();
  if (d.toDateString() === n.toDateString()) return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((n.getTime() - d.getTime()) / 86_400_000);
  return days <= 1 ? 'Yesterday' : days < 7 ? d.toLocaleDateString('en-GB', { weekday: 'short' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

/** O detalhe de um pedido vem como JSON da ferramenta: mostra-se como linhas legíveis. */
export function detailLines(detail: string, max = 14): string[] {
  try {
    const o = JSON.parse(detail);
    if (o && typeof o === 'object' && !Array.isArray(o)) {
      const out: string[] = [];
      // o que mais interessa primeiro: onde, e o que se corre
      const first = (k: string) => (/^(path|filePath|file_path|command|url|pattern)$/.test(k) ? 0 : 1);
      for (const [k, v] of Object.entries(o as Record<string, unknown>).sort((a, b) => first(a[0]) - first(b[0]))) {
        const text = typeof v === 'string' ? v : JSON.stringify(v);
        const lines = text.split(String.fromCharCode(10));
        if (/^(content|newString|new_string|text)$/.test(k)) out.push(`${k}:`, ...lines.slice(0, 6).map((l) => `+ ${l}`), ...(lines.length > 6 ? [`  … ${lines.length - 6} more lines`] : []));
        else if (/^(oldString|old_string)$/.test(k)) out.push(`${k}:`, ...lines.slice(0, 6).map((l) => `- ${l}`));
        else out.push(`${k}: ${text.length > 140 ? `${text.slice(0, 140)}…` : text}`);
      }
      while (out.length && /^[+-] ?$/.test(out[out.length - 1])) out.pop();
      return out.slice(0, max);
    }
  } catch { /* não é JSON */ }
  return detail.split(String.fromCharCode(10)).slice(0, max);
}

type Approval = Extract<Item, { kind: 'approval' }>;
type Question = Extract<Item, { kind: 'question' }>;

export function ApprovalCard({ threadId, item, bare }: { threadId: string; item: Approval; bare?: boolean }) {
  const [busy, setBusy] = useState(false);
  const lines = item.detail ? detailLines(item.detail) : [];
  const act = async (d: 'allow' | 'deny' | 'always') => { setBusy(true); tap(d === 'deny' ? 8 : 16); try { await decide(threadId, item.id, d); } finally { setBusy(false); } };
  const tone = (l: string) => (l[0] === '+' ? 'add' : l[0] === '-' ? 'del' : '');
  return (
    <div className={bare ? 'inner' : `card appr ${item.status === 'allowed' ? 'confirm-pulse' : ''}`}>
      {!bare && <div className="kick amber">Needs your OK</div>}
      <div className="card-t">{item.title}</div>
      {item.risk && <p className="risk">{item.risk}</p>}
      {lines.length > 0 && <pre className="diff">{lines.map((l, i) => <div key={i} className={tone(l)}>{l}</div>)}</pre>}
      {item.status === 'pending' ? (
        <>
          <div className="btns">
            <button className="btn solid" disabled={busy} onClick={() => void act('allow')}>Allow</button>
            <button className="btn" disabled={busy} onClick={() => void act('deny')}>Deny</button>
          </div>
          {!item.risk && !item.tool.startsWith('clipy_') && <button className="link" disabled={busy} onClick={() => void act('always')}>Always allow this tool</button>}
        </>
      ) : <div className={`done ${item.status}`}>{item.status === 'allowed' ? (item.always ? '✓ Always allowed' : '✓ Allowed') : item.status === 'denied' ? '✕ Denied' : 'No longer needed'}</div>}
    </div>
  );
}

export function QuestionCard({ threadId, item, bare }: { threadId: string; item: Question; bare?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const pick = async (a: string) => { setBusy(true); try { await answerQuestion(threadId, item.id, a); } finally { setBusy(false); } };
  return (
    <div className={bare ? 'inner' : 'card ques'}>
      {!bare && <div className="kick blue">Question</div>}
      <div className="card-t">{item.title}</div>
      <div className="opts">
        {item.options.map((o, i) => (
          <button key={o} disabled={busy || item.status !== 'pending'} className={`opt ${item.answer === o || chosen.includes(o) ? 'on' : item.status === 'answered' ? 'off' : ''}`}
            onClick={() => { if (item.multi) setChosen(chosen.includes(o) ? chosen.filter((x) => x !== o) : [...chosen, o]); else void pick(o); }}>{o}{item.details?.[i] && <small>{item.details[i]}</small>}</button>
        ))}
      </div>
      {item.multi && item.status === 'pending' && <button className="btn solid" disabled={busy || !chosen.length} onClick={() => void pick(item.options.filter((o) => chosen.includes(o)).join(', '))}>Send</button>}
      {item.status === 'answered' && !item.options.includes(item.answer || '') && <div className="done allowed">✓ {item.answer}</div>}
      {item.status === 'expired' && <div className="done expired">No longer needed</div>}
    </div>
  );
}

function ArtifactCard({ art, agent }: { art: Artifact; agent: Agent | null }) {
  const { go, sheet } = useOpenArtifact();
  return (
    <>
      <div className="card art">
        <span className="art-ic"><Icon d={art.kind === 'screen' ? 'M3.5 5h17v11h-17z M9 20h6 M12 16v4' : 'M6 3.5h8l4 4v13H6z M14 3.5v4h4'} size={20} /></span>
        <div className="art-t"><small>{agent?.name || 'The agent'} shows you</small><b>{art.title}</b>{art.note && <span>{art.note}</span>}</div>
        <button className="btn solid sm" onClick={() => go(art)}>{art.kind === 'url' ? 'Open' : art.kind === 'screen' ? 'Watch live' : 'View'}</button>
      </div>
      {sheet}
    </>
  );
}

function ProposalCard({ id }: { id: string }) {
  const p = useStore((s) => s.proposals.find((x) => x.id === id));
  const [busy, setBusy] = useState(false);
  if (!p) return null;
  const act = async (ok: boolean) => { setBusy(true); try { await decideProposal(p.id, ok); } finally { setBusy(false); } };
  return (
    <div className="card appr">
      <div className="kick amber">Proposal</div>
      <div className="card-t">{p.summary}</div>
      <div className="chips">{p.agents.map((a) => <span key={a.name} style={{ color: a.color }}>{a.name}</span>)}</div>
      {p.status === 'pending'
        ? <div className="btns"><button className="btn solid" disabled={busy} onClick={() => void act(true)}>Create</button><button className="btn" disabled={busy} onClick={() => void act(false)}>Not now</button></div>
        : <div className={`done ${p.status === 'accepted' ? 'allowed' : 'denied'}`}>{p.status === 'accepted' ? '✓ Created on your computer' : '✕ Declined'}</div>}
    </div>
  );
}

// ── mensagens ──
type Row =
  | { k: 'text'; id: string; who: string; ts: number; text: string; streaming?: boolean; mark?: string }
  | { k: 'tools'; id: string; who: string; ts: number; items: Extract<Item, { kind: 'tool' }>[] }
  | { k: 'item'; id: string; who: string; ts: number; item: Item }
  | { k: 'dots'; id: string; who: string; ts: number };

function ToolRun({ items }: { items: Extract<Item, { kind: 'tool' }>[] }) {
  const [open, setOpen] = useState(false);
  const running = items.find((t) => t.status === 'running');
  const failed = items.some((t) => t.status === 'error');
  const label = running ? running.title : items.length === 1 ? items[0].title : `${items.length} steps · ${items[items.length - 1].title}`;
  return (
    <div className="tools">
      <button className="tool" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {running ? <span className="spin" /> : <span className={failed ? 'x' : 'ok'}>{failed ? '!' : '✓'}</span>}
        <span className="tool-l">{label}</span>
        {items.length > 1 && <Icon d={open ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} size={14} />}
      </button>
      {open && items.length > 1 && <div className="tool-list">{items.map((t) => <div key={t.id}><span className={t.status === 'error' ? 'x' : t.status === 'running' ? 'spin' : 'ok'}>{t.status === 'error' ? '!' : t.status === 'running' ? '' : '✓'}</span>{t.title}</div>)}</div>}
    </div>
  );
}

function Threads({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const threads = useStore((s) => s.threads.filter((t) => t.agentId === agent.id && !t.archived).sort((a, b) => b.updatedAt - a.updatedAt));
  const cur = useStore((s) => threadOf(s, agent.id));
  const label = (t: (typeof threads)[number]) => (t.origin?.kind === 'routine' ? 'routine · ' : t.origin?.kind === 'agent' ? 'from a teammate · ' : '') + fmtTime(t.updatedAt);
  return (
    <div className="sheet low" role="dialog" aria-label="Conversations" onClick={onClose}>
      <div className="threads" onClick={(e) => e.stopPropagation()}>
        <div className="threads-h">Conversations with {agent.name}</div>
        <button className={`thr ${cur === null ? 'on' : ''}`} onClick={() => { pickThread(agent.id, null); onClose(); }}><b>＋ New conversation</b></button>
        {threads.map((t) => <button key={t.id} className={`thr ${t.id === cur ? 'on' : ''}`} onClick={() => { pickThread(agent.id, t.id); onClose(); }}><b>{t.title}</b><span>{label(t)}</span></button>)}
      </div>
    </div>
  );
}

export function Chat({ cid }: { cid: string }) {
  const s = useStore((x) => x);
  const ch = channelOf(s, cid);
  const dm = ch ? null : agentOf(s, cid);
  const tid = keyThread(s, cid);
  const items = (tid && s.items[tid]) || [];
  const running = !!dm && !!tid && !!s.live[dm.id]?.runningThreads.includes(tid);
  const paused = !!s.threads.find((thread) => thread.id === tid)?.queuePaused;
  const queued = items.filter((item): item is Extract<Item, { kind: 'user' }> => item.kind === 'user' && !!item.queued);
  const typingIds = ch ? ch.memberIds.filter((m) => s.live[m]?.runningThreads.length) : running ? [dm!.id] : [];
  const [draft, setDraft] = useState('');
  const [threads, setThreads] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [how, setHow] = useState<'now' | 'aside' | 'queue'>('now');
  const ways: ('now' | 'aside' | 'queue')[] = dm?.engine === 'claude' ? ['now', 'aside', 'queue'] : dm?.engine === 'codex' ? ['now', 'queue'] : ['queue'];
  const background = dm ? (s.live[dm.id]?.background || []).filter((b) => b.threadId === tid) : [];
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const ta = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (tid) void loadItems(tid, true); }, [tid]);
  useEffect(() => { if (!running) { setStopping(false); setHow('now'); } }, [running, tid]);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const owner = dm?.id || '';
    for (const it of conversationItems(items)) {
      const who = it.kind === 'user' ? 'you' : it.kind === 'text' && it.from ? it.from : owner || (ch?.leadId ?? '');
      if (it.kind === 'text') { if (it.text.trim()) out.push({ k: 'text', id: it.id, who, ts: it.ts, text: it.text, streaming: it.streaming, mark: it.side ? 'On the side' : undefined }); }
      else if (it.kind === 'user' && !it.queued && !it.cancelled) out.push({ k: 'text', id: it.id, who: 'you', ts: it.ts, text: it.text, mark: it.side ? 'asked on the side' : it.steered ? 'sent while working' : undefined });
      else if (it.kind === 'tool') {
        const last = out[out.length - 1];
        if (last && last.k === 'tools') last.items.push(it); else out.push({ k: 'tools', id: it.id, who, ts: it.ts, items: [it] });
      } else if (['approval', 'question', 'artifact', 'proposal', 'handoff', 'notice', 'app'].includes(it.kind)) out.push({ k: 'item', id: it.id, who, ts: it.ts, item: it });
    }
    const last = items[items.length - 1];
    const streaming = last && last.kind === 'text' && last.streaming;
    if (typingIds.length && !streaming) out.push({ k: 'dots', id: 'dots', who: typingIds[0], ts: Date.now() });
    return out;
  }, [items, typingIds.join(','), dm?.id]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [rows.length, items[items.length - 1]]);

  const name = (id: string) => (id === 'you' ? s.profile.name || 'You' : agentOf(s, id)?.name || 'Agent');
  async function queueAction(action: 'now' | 'remove' | 'edit' | 'resume', item?: Extract<Item, { kind: 'user' }>) {
    if (!tid || pending) return;
    setPending(true);
    setErr(null);
    const queue = `/api/threads/${tid}/queue`;
    try {
      if (action === 'resume') await call('POST', queue + '/resume');
      else if (item && action === 'now') await call('POST', queue + '/' + item.id + '/now');
      else if (item) {
        await call('DELETE', queue + '/' + item.id);
        if (action === 'edit') { setDraft((text) => [text, item.text].filter(Boolean).join('\n\n')); ta.current?.focus(); }
      }
    } catch (error) { setErr((error as Error).message); }
    finally { setPending(false); }
  }
  const send = async () => {
    const t = draft.trim();
    if (!t) return;
    tap(8);
    setDraft(''); setErr(null); stick.current = true;
    if (ta.current) ta.current.style.height = 'auto';
    try {
      if (running && tid && how === 'aside') await call('POST', `/api/threads/${tid}/aside`, { text: t });
      else await sendMessage(cid, t, false, running && how === 'queue');
      setHow('now');
    } catch (e) { setErr((e as Error).message); setDraft(t); }
  };
  const [opened] = useState(Date.now);
  const status = ch ? ch.memberIds.map((m) => agentOf(s, m)?.name).filter(Boolean).join(' · ') : dm ? (s.live[dm.id]?.label || (dm.tagline && stateOf(s, dm.id) === 'idle' ? dm.tagline : STATE_TEXT[stateOf(s, dm.id)])) : '';
  const typingName = typingIds.length ? `${typingIds.map((i) => agentOf(s, i)?.name).filter(Boolean).slice(0, 2).join(' and ')} typing…` : null;
  if (!ch && !dm) return <div className="screen"><header className="bar"><BackBtn /><b>Conversation</b></header><p className="empty">This conversation no longer exists.</p></div>;

  return (
    <div className="screen chat">
      <header className="bar chat-h">
        <BackBtn />
        {dm && <span className="h-face" data-face={dm.id}><Face shape={dm.shape} color={dm.color} size={42} state={stateOf(s, dm.id)} chief={s.teams.find((t) => t.id === dm.teamId)?.chiefId === dm.id} /></span>}
        {ch && <span className="hash">#</span>}
        <div className="h-t">
          <b>{ch ? ch.name : dm!.name}</b>
          <span className={typingName || stateOf(s, dm?.id || '') === 'work' ? 'live' : ''}>{typingName || status}</span>
        </div>
        {dm && <button className="icon-btn" onClick={() => { void startCall(dm.id); }} aria-label={`Call ${dm.name}`}><Icon d="M7 3.8h3l1.3 4-2.1 1.5a11.5 11.5 0 0 0 5.5 5.5l1.5-2.1 4 1.3v3a2 2 0 0 1-2.2 2A15.8 15.8 0 0 1 5 6a2 2 0 0 1 2-2.2z" size={20} /></button>}
        {dm && <button className="icon-btn" onClick={() => setThreads(true)} aria-label="Conversations"><Icon d="M4.5 5.5h15v10h-9l-4.5 3.5v-3.5h-1.5z" size={20} /></button>}
      </header>

      <div className="msgs" ref={scroller} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {!rows.length && (
          <div className="empty-chat">
            {dm && <Face shape={dm.shape} color={dm.color} size={96} state={stateOf(s, dm.id)} />}
            <h3>{dm ? `Talk to ${dm.name}` : `#${ch!.name}`}</h3>
            <p>{dm ? dm.tagline || dm.role : 'Write to the channel’s members.'}</p>
            {dm && (() => {
              const others = s.threads.filter((t) => t.agentId === dm.id && !t.archived && t.id !== tid);
              const shown = s.artifacts.filter((a) => a.agentId === dm.id).length;
              if (!others.length && !shown) return null;
              return (
                <div className="ec-links">
                  {!!others.length && <button onClick={() => setThreads(true)}><b>{others.length}</b> {others.every((t) => t.origin?.kind === 'agent') ? (others.length === 1 ? 'conversation with teammates' : 'conversations with teammates') : others.length === 1 ? 'older conversation' : 'older conversations'}</button>}
                  {!!shown && <button onClick={() => open({ kind: 'shown' })}><b>{shown}</b> {shown === 1 ? 'thing shown' : 'things shown'}</button>}
                </div>
              );
            })()}
          </div>
        )}
        {rows.map((r, i) => {
          const prev = rows[i - 1];
          const head = !prev || prev.who !== r.who || r.ts - prev.ts > 10 * 60_000;
          const a = r.who === 'you' ? null : agentOf(s, r.who);
          const color = r.who === 'you' ? 'var(--c-text-soft)' : a?.color;
          const mine = r.who === 'you';
          return (
            <div key={r.id} className={`msg ${r.ts > opened ? 'fresh' : ''} ${head && i > 0 ? 'gap' : ''} ${mine ? 'mine' : ''}`}>
              <div className="m-av">{head && !mine && a && <Face shape={a.shape} color={a.color} size={38} state={stateOf(s, a.id)} paused={r.k !== 'dots'} />}</div>
              <div className="m-b">
                {head && !mine && <div className="m-h"><b style={{ color }}>{name(r.who)}</b><span>{fmtTime(r.ts)}</span></div>}
                {r.k === 'text' && (mine ? <><div className="bubble">{r.text}</div>{r.mark && <div className="m-mark">{r.mark}</div>}</> : <div className={`md ${r.mark ? 'side' : ''} ${r.streaming ? 'streaming' : ''}`}><Markdown remarkPlugins={[remarkGfm]}>{r.text}</Markdown></div>)}
                {r.k === 'tools' && <ToolRun items={r.items} />}
                {r.k === 'dots' && <div className="dots"><i /><i /><i /></div>}
                {r.k === 'item' && r.item.kind === 'approval' && <ApprovalCard threadId={tid!} item={r.item} />}
                {r.k === 'item' && r.item.kind === 'question' && <QuestionCard threadId={tid!} item={r.item} />}
                {r.k === 'item' && r.item.kind === 'artifact' && (() => { const art = s.artifacts.find((x) => x.id === (r.item as Extract<Item, { kind: 'artifact' }>).artifactId); return art ? <ArtifactCard art={art} agent={a} /> : null; })()}
                {r.k === 'item' && r.item.kind === 'proposal' && <ProposalCard id={r.item.proposalId} />}
                {r.k === 'item' && r.item.kind === 'handoff' && <details className="note-row"><summary>↗ Asked {r.item.agentName || name(r.item.toAgentId)}: {r.item.text.slice(0, 90)} · {r.item.status === 'done' ? 'replied' : r.item.status === 'failed' ? 'couldn’t finish' : 'working…'}</summary>{r.item.result && <Markdown>{r.item.result}</Markdown>}</details>}
                {r.k === 'item' && r.item.kind === 'notice' && <div className={`notice ${r.item.tone}`}>{r.item.text}</div>}
                {r.k === 'item' && r.item.kind === 'app' && <div className="notice info">{r.item.status === 'pending' ? `Wants to connect ${r.item.offer.name}. Open Clipy on your computer to fill in the account details.` : r.item.status === 'added' ? `✓ ${r.item.offer.name} connected` : `${r.item.offer.name}: not connected`}</div>}
              </div>
            </div>
          );
        })}
      </div>

      {err && <div className="err-bar" role="alert">{err}</div>}
      {!!queued.length && <section className="waiting-messages" aria-label="Waiting messages">
        <header><span>{paused ? 'Queue paused' : 'In queue'} · {queued.length}</span>{paused && <button type="button" disabled={pending} onClick={() => void queueAction('resume')}>Resume</button>}</header>
        <ul>{queued.map((item) => <li key={item.id}>
          <span title={item.text}>{item.text}</span>
          <button type="button" disabled={pending || stopping} onClick={() => void queueAction('now', item)}>{running ? 'Stop & send' : 'Send next'}</button>
          {!item.files?.length && <button type="button" disabled={pending} onClick={() => void queueAction('edit', item)}>Edit</button>}
          <button type="button" disabled={pending} onClick={() => void queueAction('remove', item)} aria-label="Remove queued message">×</button>
        </li>)}</ul>
      </section>}
      {!!background.length && !running && <div className="bg-line"><i /><span>{background.length > 1 ? `${background.length} things running in the background` : `${background[0].title} · in the background`}</span><button type="button" onClick={() => void call('POST', `/api/threads/${tid}/background/stop`).catch((e) => setErr((e as Error).message))}>Stop</button></div>}
      {running && !!draft.trim() && ways.length > 1 && <div className="how" role="radiogroup" aria-label="How to send while it works">{ways.map((w) => <button key={w} type="button" role="radio" aria-checked={how === w} className={how === w ? 'on' : ''} onClick={() => { setHow(w); ta.current?.focus(); }}>{w === 'now' ? 'Tell it now' : w === 'aside' ? 'Ask on the side' : 'When it’s done'}</button>)}</div>}
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <textarea
          ref={ta} rows={1} value={draft} enterKeyHint="send" placeholder={ch ? `Message #${ch.name}` : `Message ${dm!.name}`}
          onChange={(e) => { setDraft(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(120, e.target.scrollHeight) + 'px'; }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
        />
        {running && tid && <button type="button" className="send stop" aria-label={stopping ? 'Stopping' : 'Stop current turn'}
          disabled={stopping} onClick={async () => {
            setStopping(true); setErr(null);
            try { await stopRun(tid); } catch (error) { setErr((error as Error).message); setStopping(false); }
          }}><i /></button>}
        {(!running || draft.trim()) && <button type="submit" className="send" disabled={!draft.trim()} aria-label={running || paused ? 'Queue message' : 'Send'}><Icon d="M12 19V5 M6 11l6-6 6 6" size={20} /></button>}
      </form>
      {threads && dm && <Threads agent={dm} onClose={() => setThreads(false)} />}
    </div>
  );
}
