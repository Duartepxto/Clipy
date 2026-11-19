// Conversas de um agente (como no Orbit): escolher, procurar, fixar, renomear, apagar,
// e o menu "…" do chat com o que se faz à conversa e ao agente.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Agent, Item, Thread } from '../../../shared/types.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { api, loadThread, openAgent, setThread, useStore } from '../store.ts';
import type { Panel } from '../store.ts';

export function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

const patchThread = (id: string, b: Partial<Thread>) => api('PATCH', `/api/threads/${id}`, b);

/** Fecha um menu ao clicar fora ou com Escape. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', key, true);
    return () => { removeEventListener('pointerdown', down, true); removeEventListener('keydown', key, true); };
  }, [open, close]);
  return ref;
}

function originText(t: Thread, agents: Agent[]) {
  if (t.origin?.kind === 'routine') return 'routine';
  if (t.origin?.kind === 'agent') { const o = t.origin.agentId; return `from ${agents.find((a) => a.id === o)?.name || 'a teammate'}`; }
  return '';
}

// ── a lista de conversas ──
export function ThreadPicker({ agent, threadId, mine, onClose }: { agent: Agent; threadId: string | null; mine: Thread[]; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const running = useStore((s) => s.live[agent.id]?.runningThreads || []);
  const agents = useStore((s) => s.agents);
  const ref = useDismiss(true, onClose);
  const list = useMemo(() => {
    const f = q.trim().toLowerCase();
    return mine.filter((t) => !f || t.title.toLowerCase().includes(f));
  }, [mine, q]);
  const pinned = list.filter((t) => t.pinned);
  const rest = list.filter((t) => !t.pinned && t.origin?.kind !== 'agent');
  const teammates = list.filter((t) => !t.pinned && t.origin?.kind === 'agent');
  const pick = (id: string | null) => { setThread(agent.id, id); onClose(); };
  const del = async (t: Thread) => {
    setErr(null);
    try {
      await api('DELETE', `/api/threads/${t.id}`);
      if (t.id === threadId) setThread(agent.id, null);
      setSure(null);
    } catch (e) { setErr((e as Error).message); }
  };

  const row = (t: Thread) => {
    const on = t.id === threadId;
    const run = running.includes(t.id);
    if (edit === t.id) {
      return (
        <form key={t.id} className="tp-row editing" onSubmit={(e) => { e.preventDefault(); const v = (new FormData(e.currentTarget).get('t') as string).trim(); if (v) void patchThread(t.id, { title: v }); setEdit(null); }}>
          <input name="t" defaultValue={t.title} autoFocus maxLength={80} onBlur={(e) => e.currentTarget.form?.requestSubmit()} />
        </form>
      );
    }
    if (sure === t.id) {
      return (
        <div key={t.id} className="tp-row confirm">
          <span>Delete <b>{t.title}</b>? Files the agent made stay.</span>
          <button className="btn sm" onClick={() => setSure(null)}>No</button>
          <button className="btn sm danger" onClick={() => void del(t)}>Delete</button>
        </div>
      );
    }
    return (
      <div key={t.id} className={`tp-row ${on ? 'on' : ''}`}>
        <button className="tp-main" onClick={() => pick(t.id)}>
          <span className={`tp-dot ${run ? 'run' : ''}`} style={{ ['--c' as string]: agent.color }} />
          <span className="tp-title">{t.title}</span>
          <span className="tp-meta">{[originText(t, agents), run ? 'working' : ago(t.updatedAt)].filter(Boolean).join(' · ')}</span>
        </button>
        <span className="tp-acts">
          <button title={t.pinned ? 'Unpin' : 'Pin to top'} onClick={() => void patchThread(t.id, { pinned: !t.pinned })}><Icon name="pin" size={13} /></button>
          <button title="Rename" onClick={() => setEdit(t.id)}><Icon name="edit" size={13} /></button>
          <button title={run ? 'Stop it first' : 'Delete'} disabled={run} onClick={() => setSure(t.id)}><Icon name="trash" size={13} /></button>
        </span>
      </div>
    );
  };

  return (
    <div className="thread-pop" ref={ref} role="dialog" aria-label={`Conversations with ${agent.name}`}>
      <div className="tp-head">
        <Icon name="search" size={14} />
        <input placeholder={`Search ${mine.length} conversations`} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <button className="btn sm" onClick={() => pick(null)}><Icon name="plus" size={13} /> New</button>
      </div>
      {err && <p className="tp-err">{err}</p>}
      <div className="tp-list">
        {!!pinned.length && <><span className="tp-sec">Pinned</span>{pinned.map(row)}</>}
        {!!rest.length && <><span className="tp-sec">{pinned.length ? 'Recent' : 'Conversations'}</span>{rest.map(row)}</>}
        {!!teammates.length && <><span className="tp-sec">Team conversations</span>{teammates.map(row)}</>}
        {!list.length && <p className="tp-empty">{q ? 'No conversation by that name.' : 'You haven’t talked to this agent yet.'}</p>}
      </div>
    </div>
  );
}

// ── exportar ──
function toMarkdown(agent: Agent, t: Thread | undefined, items: Item[]) {
  const out = [`# ${t?.title || `Conversation with ${agent.name}`}`, '', `_${agent.name} · ${new Date(t?.createdAt || Date.now()).toLocaleString('en-GB')}_`, ''];
  for (const it of items) {
    if (it.kind === 'user') out.push(`**You:** ${it.text}`, '');
    else if (it.kind === 'text' && it.text.trim()) out.push(`**${agent.name}:** ${it.text}`, '');
    else if (it.kind === 'tool') out.push(`> ${it.status === 'error' ? '✗' : '✓'} ${it.title}`, '');
    else if (it.kind === 'approval') out.push(`> Request: ${it.title} (${it.status})`, '');
    else if (it.kind === 'notice') out.push(`> ${it.text}`, '');
  }
  return out.join('\n');
}
function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 50) || 'conversation';

// ── o menu "…" do chat ──
type Entry = { icon: IconName; label: string; hint?: string; danger?: boolean; disabled?: boolean; run: () => void | Promise<void> } | 'sep' | { head: string };

export function ChatMenu({ agent, thread, running, onRename, onClose }: { agent: Agent; thread: Thread | undefined; running: boolean; onRename: () => void; onClose: () => void }) {
  const ref = useDismiss(true, onClose);
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const items = useStore((s) => (thread ? s.items[thread.id] : undefined));
  const flash = (t: string) => { setDone(t); setTimeout(onClose, 700); };
  const panel = (p: Panel) => { openAgent(agent.id, p); onClose(); };
  const md = async () => { if (!thread) return ''; await loadThread(thread.id); return toMarkdown(agent, thread, items || []); };

  const entries: Entry[] = [
    { head: 'Conversation' },
    { icon: 'edit', label: 'Rename', disabled: !thread, run: () => { onRename(); onClose(); } },
    { icon: 'pin', label: thread?.pinned ? 'Unpin' : 'Pin to top', disabled: !thread, run: async () => { await patchThread(thread!.id, { pinned: !thread!.pinned }); onClose(); } },
    { icon: 'copy', label: 'Copy conversation', hint: 'As Markdown', disabled: !items?.length, run: async () => { await navigator.clipboard.writeText(await md()); flash('Copied'); } },
    { icon: 'download', label: 'Export to file', disabled: !items?.length, run: async () => { download(`${slug(thread?.title || agent.name)}.md`, await md()); onClose(); } },
    { icon: 'stopCircle', label: 'Stop working', disabled: !running, run: async () => { await api('POST', `/api/threads/${thread!.id}/stop`); onClose(); } },
    { icon: 'archive', label: 'Archive', hint: 'Leaves the list; data stays', disabled: !thread || running, run: async () => { await patchThread(thread!.id, { archived: true }); setThread(agent.id, null); onClose(); } },
    { icon: 'trash', label: 'Delete conversation', danger: true, disabled: !thread || running, run: () => setSure(true) },
    'sep',
    { head: agent.name },
    { icon: 'user', label: 'Profile', run: () => panel('profile') },
    { icon: 'cpu', label: 'Engine & model', run: () => panel('engine') },
    { icon: 'brain', label: 'Memory', run: () => panel('memory') },
    { icon: 'shield', label: 'Approvals', run: () => panel('approvals') },
    { icon: 'activity', label: 'Activity', run: () => panel('activity') },
  ];

  if (sure && thread) {
    return (
      <div className="chat-menu" ref={ref} role="dialog">
        <p className="cm-sure">Delete <b>{thread.title}</b>? The transcript goes; files {agent.name} made stay.</p>
        <div className="cm-sure-b">
          <button className="btn sm" onClick={() => setSure(false)}>Cancel</button>
          <button className="btn sm danger" onClick={async () => { await api('DELETE', `/api/threads/${thread.id}`); setThread(agent.id, null); onClose(); }}>Delete</button>
        </div>
      </div>
    );
  }
  return (
    <div className="chat-menu" ref={ref} role="menu">
      {done && <div className="cm-done"><Icon name="check" size={14} /> {done}</div>}
      {entries.map((e, i) => {
        if (e === 'sep') return <hr key={i} />;
        if ('head' in e) return <span key={i} className="cm-head">{e.head}</span>;
        return (
          <button key={i} role="menuitem" className={e.danger ? 'danger' : ''} disabled={e.disabled} onClick={() => void e.run()}>
            <Icon name={e.icon} size={15} />
            <span>{e.label}{e.hint && <em>{e.hint}</em>}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Outras conversas do mesmo agente a trabalhar (como o "Other activity" do Orbit). */
export function OtherActivity({ agent, threadId, mine }: { agent: Agent; threadId: string | null; mine: Thread[] }) {
  const running = useStore((s) => s.live[agent.id]?.runningThreads || []);
  const others = mine.filter((t) => t.id !== threadId && running.includes(t.id));
  if (!others.length) return null;
  const t = others[0];
  return (
    <button className="other-act" style={{ ['--c' as string]: agent.color }} onClick={() => setThread(agent.id, t.id)}>
      <i className="tp-dot run" />
      <span>{others.length > 1 ? `${others.length} other conversations working` : <>Working on <b>{t.title}</b></>}</span>
      <Icon name="arrowRight" size={13} />
    </button>
  );
}

