// "Hoje": o ecrã inicial. Primeiro o que precisa de ti, depois quem está a trabalhar,
// o que ficou pronto e o que vem a seguir. Tudo vem do estado real dos agentes.
import { useMemo, useState } from 'react';
import type { Agent } from '../../../shared/types.ts';
import { nextRunAt } from '../agent/SystemPanels.tsx';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { goTo, openAgent, openSettings, sendMessage, setThread, setUi, showArtifact, useStore } from '../store.ts';

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 19 ? 'Good afternoon' : 'Good evening'; };

export function Today() {
  const profile = useStore((s) => s.profile);
  const agents = useStore((s) => s.agents);
  const live = useStore((s) => s.live);
  const threads = useStore((s) => s.threads);
  const artifacts = useStore((s) => s.artifacts);
  const proposals = useStore((s) => s.proposals);
  const routines = useStore((s) => s.routines);
  const seen = useStore((s) => s.ui.seen);
  const byId = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);

  const openThread = (a: Agent, threadId?: string) => { openAgent(a.id); if (threadId) setThread(a.id, threadId); };
  const asking = agents.filter((a) => live[a.id]?.pending);
  const stalled = agents.filter((a) => live[a.id]?.state === 'stalled');
  const props = proposals.filter((p) => p.status === 'pending');
  const working = agents.filter((a) => live[a.id]?.runningThreads.length && !live[a.id]?.pending);
  const shown = artifacts.filter((x) => x.kind !== 'screen' && Date.now() - x.createdAt < 3 * 86_400_000).sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
  const since = Date.now() - 86_400_000;
  const done = threads.filter((t) => !t.archived && t.updatedAt > since && !agents.some((a) => live[a.id]?.runningThreads.includes(t.id)))
    .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
  const next = routines.map((r) => ({ r, at: nextRunAt(r) })).filter((x) => x.at && x.at - Date.now() < 86_400_000).sort((a, b) => a.at! - b.at!).slice(0, 4);
  const needs = asking.length + stalled.length + props.length;

  return (
    <div className="today">
      <header className="td-head">
        <h1>{greeting()}{profile.name ? `, ${profile.name.split(' ')[0]}` : ''}.</h1>
        <p>{needs ? `${needs} ${needs === 1 ? 'thing needs' : 'things need'} you` : working.length ? `${working.length} ${working.length === 1 ? 'agent is' : 'agents are'} working. Nothing needs you.` : 'All quiet. Ask for something below.'}</p>
      </header>

      <QuickAsk />

      {needs > 0 && (
        <section className="td-sec">
          <h2>Needs you</h2>
          {asking.map((a) => (
            <div key={a.id} className="td-card ask">
              <Face shape={a.shape} color={a.color} size={34} state="ask" paused />
              <p><b>{a.name}</b> is waiting for your OK{live[a.id].pending > 1 ? ` on ${live[a.id].pending} things` : ''}{live[a.id].label ? <span> · {live[a.id].label}</span> : null}</p>
              <button className="btn sm primary" onClick={() => openThread(a, live[a.id].runningThreads[0])}>Review</button>
            </div>
          ))}
          {props.map((p) => { const a = byId.get(p.agentId); return a && (
            <div key={p.id} className="td-card ask">
              <Face shape={a.shape} color={a.color} size={34} paused />
              <p><b>{a.name}</b> proposes {p.agents.length} new {p.agents.length === 1 ? 'agent' : 'agents'}</p>
              <button className="btn sm primary" onClick={() => openThread(a, p.threadId)}>Review</button>
            </div>
          ); })}
          {stalled.map((a) => (
            <div key={a.id} className="td-card bad">
              <Face shape={a.shape} color={a.color} size={34} state="stalled" paused />
              <p><b>{a.name}</b> stopped with an error{live[a.id]?.label ? <span> · {live[a.id].label}</span> : null}</p>
              <button className="btn sm" onClick={() => openThread(a, live[a.id]?.runningThreads[0])}>Open</button>
            </div>
          ))}
        </section>
      )}

      {working.length > 0 && (
        <section className="td-sec">
          <h2>Working now</h2>
          {working.map((a) => (
            <button key={a.id} className="td-card link" onClick={() => openThread(a, live[a.id].runningThreads[0])}>
              <Face shape={a.shape} color={a.color} size={34} state={live[a.id].state} paused />
              <p><b>{a.name}</b> {live[a.id].label || live[a.id].bubble || 'is working…'}</p>
              <span className="td-dots" aria-hidden="true"><i /><i /><i /></span>
            </button>
          ))}
        </section>
      )}

      {(shown.length > 0 || done.length > 0) && (
        <section className="td-sec">
          <h2>Ready · last 24 h</h2>
          <div className="td-grid">
            {shown.map((x) => { const a = byId.get(x.agentId); return a && (
              <button key={x.id} className={`td-tile ${seen[x.id] ? '' : 'new'}`} onClick={() => showArtifact(x.id)}>
                <span className="td-tile-k" style={{ color: a.color }}><Icon name={x.kind === 'url' ? 'globe' : 'file'} size={13} />{a.name} shows you</span>
                <b>{x.title}</b>
                <small>{x.note || ago(x.createdAt)}</small>
              </button>
            ); })}
            {done.map((t) => { const a = byId.get(t.agentId); return a && (
              <button key={t.id} className="td-tile" onClick={() => openThread(a, t.id)}>
                <span className="td-tile-k" style={{ color: a.color }}><Icon name="chat" size={13} />{a.name}{t.origin?.kind === 'routine' ? ' · routine' : t.origin?.kind === 'agent' ? ' · for a teammate' : ''}</span>
                <b>{t.title}</b>
                <small>{ago(t.updatedAt)}</small>
              </button>
            ); })}
          </div>
        </section>
      )}

      <section className="td-sec">
        <h2>Coming up</h2>
        {next.length ? next.map(({ r, at }) => { const a = byId.get(r.agentId); return a && (
          <div key={r.id} className="td-row">
            <time>{new Date(at!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
            <Face shape={a.shape} color={a.color} size={22} paused />
            <span><b>{a.name}</b> · {r.title}</span>
          </div>
        ); }) : (
          <p className="td-empty">No routines in the next 24 hours. <button className="link" onClick={() => goTo('routines')}>Set one up</button> — for example a morning summary of your email or the news.</p>
        )}
      </section>

      {agents.length <= 1 && (
        <section className="td-sec">
          <h2>Get started</h2>
          <div className="td-grid">
            <button className="td-tile" onClick={() => setUi({ newAgent: { teamId: null } })}><span className="td-tile-k"><Icon name="plus" size={13} />Team</span><b>Add an agent</b><small>One for code, one for research, one for your inbox…</small></button>
            <button className="td-tile" onClick={() => openSettings('telemovel')}><span className="td-tile-k"><Icon name="phone" size={13} />Phone</span><b>Pair your phone</b><small>Approve and reply from anywhere.</small></button>
          </div>
        </section>
      )}
    </div>
  );
}

/** Pedir alguma coisa sem sair de Hoje: vai para o Clipy (ou outro agente escolhido). */
function QuickAsk() {
  const agents = useStore((s) => s.agents);
  const recipientId = useStore((s) => s.ui.recipient);
  const to = agents.find((a) => a.id === recipientId) || agents.find((a) => a.central) || agents[0];
  const [text, setText] = useState('');
  const [pick, setPick] = useState(false);
  if (!to) return null;
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    setUi((u) => ({ thread: { ...u.thread, [to.id]: null } }));
    openAgent(to.id);
    setUi((u) => ({ thread: { ...u.thread, [to.id]: null } }));
    await sendMessage(to.id, t);
  };
  return (
    <div className="td-ask" data-tour="composer">
      <button className="td-to" onClick={() => setPick((v) => !v)} aria-haspopup="listbox" aria-expanded={pick}>
        <Face shape={to.shape} color={to.color} size={22} paused /><span style={{ color: to.color }}>{to.name}</span><Icon name="chevDown" size={12} />
      </button>
      <input value={text} placeholder={`Ask ${to.name} anything…`} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void send()} />
      <button className="send-btn" disabled={!text.trim()} onClick={() => void send()} aria-label="Send"><Icon name="arrowUp" size={16} stroke={2.2} /></button>
      {pick && (
        <div className="td-pick" role="listbox" onMouseLeave={() => setPick(false)}>
          {agents.map((a) => (
            <button key={a.id} role="option" aria-selected={a.id === to.id} onClick={() => { setUi({ recipient: a.id }); setPick(false); }}>
              <Face shape={a.shape} color={a.color} size={22} paused /><b style={{ color: a.color }}>{a.name}</b><span>{a.role}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
