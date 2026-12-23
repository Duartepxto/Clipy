import { useEffect, useMemo, useRef, useState } from 'react';
import { Face } from '../ui/Face.tsx';
import { Ask, usePending } from '../work/Work.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { api, openAgent, openChannel, openProject, openProjects, openSettings, setThread, setUi, showArtifact, useStore } from '../store.ts';
import { newProject } from '../home/Project.tsx';
import { startTour } from './Tour.tsx';

// ── ⌘K: procurar qualquer coisa ──
interface Hit { id: string; icon?: IconName; face?: { shape: string; color: string }; title: string; sub: string; run: () => void; group?: string }
const GROUP: Record<string, string> = { channel: 'Channels', agent: 'Agents', conversation: 'Conversations', shown: 'Shown', action: 'Actions', team: 'Teams', message: 'In messages' };
const groupOf = (h: Hit) => h.group || (h.face ? 'agent' : h.sub === 'channel' ? 'channel' : h.sub.startsWith('conversation') ? 'conversation' : h.sub.startsWith('shown') ? 'shown' : h.sub === 'team' ? 'team' : 'action');

export function Palette() {
  const agents = useStore((s) => s.agents);
  const threads = useStore((s) => s.threads);
  const artifacts = useStore((s) => s.artifacts);
  const teams = useStore((s) => s.teams);
  const channels = useStore((s) => s.channels);
  const projects = useStore((s) => s.projects);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const close = () => setUi({ palette: false });
  // o texto das mensagens procura-se no servidor (com uma pequena pausa enquanto escreves)
  const [found, setFound] = useState<{ threadId: string; agentId: string; ts: number; who: string; snippet: string }[]>([]);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 3) { setFound([]); return; }
    const h = setTimeout(() => { void api<typeof found>('GET', `/api/search?q=${encodeURIComponent(t)}`).then(setFound).catch(() => setFound([])); }, 220);
    return () => clearTimeout(h);
  }, [q]);
  const hits = useMemo<Hit[]>(() => {
    const t = q.trim().toLowerCase();
    const m = (s: string) => !t || s.toLowerCase().includes(t);
    const out: Hit[] = [];
    for (const c of channels) if (m(`#${c.name} channel`)) out.push({ id: c.id, icon: 'chat', title: `#${c.name}`, sub: 'channel', run: () => openChannel(c.id) });
    for (const a of agents) if (m(a.name + ' ' + a.role)) out.push({ id: a.id, face: a, title: a.name, sub: a.role, run: () => openAgent(a.id) });
    for (const th of [...threads].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40)) {
      const a = agents.find((x) => x.id === th.agentId);
      if (a && m(th.title)) out.push({ id: th.id, icon: 'chat', title: th.title, sub: `conversation with ${a.name}`, run: () => { openAgent(a.id); setThread(a.id, th.id); } });
    }
    for (const ar of artifacts) if (m(ar.title)) out.push({ id: ar.id, icon: 'eye', title: ar.title, sub: `shown by ${agents.find((x) => x.id === ar.agentId)?.name}`, run: () => showArtifact(ar.id) });
    for (const p of projects) if (m(p.name + ' project')) out.push({ id: p.id, icon: 'folder', title: p.name, sub: 'project', run: () => openProject(p.id) });
    const actions: Hit[] = [
      { id: 'new', icon: 'plus', title: 'New agent', sub: 'action', run: () => setUi({ newAgent: { teamId: null } }) },
      { id: 'team', icon: 'users', title: 'New team', sub: 'action', run: () => setUi({ newAgent: { teamId: '__new' } }) },
      { id: 'chan', icon: 'chat', title: 'New channel', sub: 'action', run: () => setUi({ newChannel: true, newAgent: null, settings: false }) },
      { id: 'projects', icon: 'folder', title: 'Projects', sub: 'action', run: () => openProjects() },
      { id: 'newproj', icon: 'folder', title: 'New project', sub: 'action', run: () => void newProject() },
      { id: 'routines', icon: 'clock', title: 'Routines', sub: 'action', run: () => openSettings('rotinas') },
      { id: 'settings', icon: 'gear', title: 'Settings', sub: 'action', run: () => openSettings() },
      { id: 'engines', icon: 'retry', title: 'Look for engines again', sub: 'action', run: () => void api('POST', '/api/engines/refresh') },
      { id: 'tour', icon: 'sparkle', title: 'Take the Clipy tour', sub: 'action', run: startTour },
    ];
    out.push(...actions.filter((a) => m(a.title)));
    for (const tm of teams) if (t && m(tm.name)) { const c = agents.find((a) => a.id === tm.chiefId); if (c) out.push({ id: tm.id, icon: 'users', title: tm.name, sub: 'team', run: () => openAgent(c.id) }); }
    const head = out.slice(0, 22);
    for (const f of found) {
      const a = agents.find((x) => x.id === f.agentId);
      if (!a) continue;
      const th = threads.find((x) => x.id === f.threadId);
      head.push({ id: `msg-${f.threadId}-${f.ts}`, icon: 'search', title: f.snippet, sub: `${f.who} · ${new Date(f.ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}${th ? '' : ' · archived'}`, group: 'message', run: () => { openAgent(a.id); setThread(a.id, f.threadId); } });
    }
    return head;
  }, [q, agents, threads, artifacts, teams, channels, found]);
  useEffect(() => setSel(0), [q]);
  return (
    <div className="scrim" onPointerDown={close}>
      <div className="palette" onPointerDown={(e) => e.stopPropagation()}>
        <div className="pal-input"><Icon name="search" size={16} /><input autoFocus placeholder="Search agents, conversations, things you’ve been shown…" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
            else if (e.key === 'Enter' && hits[sel]) { hits[sel].run(); close(); }
            else if (e.key === 'Escape') close();
          }} /><kbd>esc</kbd></div>
        <div className="pal-list">
          {hits.map((h, i) => (
            <div key={h.id} className="pal-row">
              {(i === 0 || groupOf(hits[i - 1]) !== groupOf(h)) && <div className="pal-group">{GROUP[groupOf(h)]}</div>}
              <button className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={() => { h.run(); close(); }} ref={(el) => { if (i === sel) el?.scrollIntoView({ block: 'nearest' }); }}>
                {h.face ? <span className="pal-ic"><Face shape={h.face.shape as never} color={h.face.color} size={26} paused /></span> : <span className="pal-ic"><Icon name={h.icon!} size={15} /></span>}
                <b>{h.title}</b><em>{groupOf(h) === 'action' ? '' : h.sub}</em>
              </button>
            </div>
          ))}
          {!hits.length && <div className="hint pad">Nothing found.</div>}
        </div>
      </div>
    </div>
  );
}

// ── Sino: o que precisa de ti ──
export function Inbox() {
  const agents = useStore((s) => s.agents);
  const live = useStore((s) => s.live);
  const proposals = useStore((s) => s.proposals.filter((p) => p.status === 'pending'));
  const artifacts = useStore((s) => s.artifacts);
  const seen = useStore((s) => s.ui.seen);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as Element).closest?.('.bell')) setUi({ inbox: false }); };
    window.addEventListener('pointerdown', off);
    return () => window.removeEventListener('pointerdown', off);
  }, []);
  const { list, decide } = usePending();
  // o pedido responde-se aqui; a linha simples fica para quando ele ainda está a chegar
  const asking = agents.filter((a) => live[a.id]?.pending && !list.some((p) => p.agentId === a.id));
  const stalled = agents.filter((a) => live[a.id]?.state === 'stalled');
  const unseen = artifacts.filter((a) => a.kind !== 'screen' && !seen[a.id] && Date.now() - a.createdAt < 7 * 86_400_000).sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
  const empty = !asking.length && !list.length && !proposals.length && !unseen.length && !stalled.length;
  const openThread = (agentId: string) => {
    openAgent(agentId);
    const t = live[agentId]?.runningThreads[0];
    if (t) setThread(agentId, t);
  };
  return (
    <div className="inbox" ref={ref}>
      <div className="inbox-h">Needs you</div>
      {empty && <div className="inbox-empty"><Face shape="clip" color="#e6e8eb" size={60} state="happy" /><span>All caught up.</span></div>}
      {list.map((p) => { const a = agents.find((x) => x.id === p.agentId); return a && <Ask key={p.item.id} p={p} agent={a} decide={decide} />; })}
      {asking.map((a) => (
        <button key={a.id} onClick={() => openThread(a.id)}><Face shape={a.shape} color={a.color} size={30} state="ask" /><span><b>{a.name}</b> asks for approval{live[a.id].pending > 1 ? ` (${live[a.id].pending})` : ''}</span></button>
      ))}
      {proposals.map((p) => { const a = agents.find((x) => x.id === p.agentId); return a && (
        <button key={p.id} onClick={() => { openAgent(a.id); setThread(a.id, p.threadId); }}><Face shape={a.shape} color={a.color} size={30} /><span><b>{a.name}</b> proposes {p.agents.length} {p.agents.length === 1 ? 'agent' : 'agents'}</span></button>
      ); })}
      {stalled.map((a) => (
        <button key={a.id} onClick={() => openAgent(a.id)}><Face shape={a.shape} color={a.color} size={30} state="stalled" /><span><b>{a.name}</b> stopped with an error</span></button>
      ))}
      {unseen.map((ar) => { const a = agents.find((x) => x.id === ar.agentId); return a && (
        <button key={ar.id} onClick={() => showArtifact(ar.id)}><Face shape={a.shape} color={a.color} size={30} /><span><b>{a.name}</b> wants to show you <i>{ar.title}</i></span></button>
      ); })}
    </div>
  );
}

// ── Definições gerais ──
