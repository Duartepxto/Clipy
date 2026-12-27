// O trabalho de toda a gente numa página: o que precisa de ti, o que está a andar, o que vem a
// seguir e o que ficou feito. Nada aqui se preenche à mão: sai das conversas e das rotinas.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Agent, Item } from '../../../shared/types.ts';
import { nextRunAt, when } from '../agent/SystemPanels.tsx';
import { api, openAgent, setThread, showArtifact, useStore } from '../store.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';

type Pending = { threadId: string; agentId: string; item: Item };

/** Pedidos de aprovação por responder, de todos os agentes. */
export function usePending() {
  const count = useStore((s) => Object.values(s.live).reduce((n, l) => n + (l.pending || 0), 0));
  const [list, setList] = useState<Pending[]>([]);
  useEffect(() => {
    // uma folga ao esvaziar: o cartão respondido ainda se está a despedir
    if (!count) { const t = setTimeout(() => setList([]), 450); return () => clearTimeout(t); }
    let on = true;
    const load = () => void api<Pending[]>('GET', '/api/pending').then((d) => { if (on) setList(d); }).catch(() => undefined);
    load();
    const t = setInterval(load, 2500);
    return () => { on = false; clearInterval(t); };
  }, [count]);
  const decide = (p: Pending) => {
    setList((l) => l.filter((x) => x.item.id !== p.item.id));
  };
  return { list, decide };
}

/** O pedido, com a resposta ali mesmo. */
export function Ask({ p, agent, decide, onOpen }: { p: Pending; agent: Agent; decide: (p: Pending) => void; onOpen?: () => void }) {
  // depois de responderes, o cartão despede-se antes de sair da lista
  const [said, setSaid] = useState<'allow' | 'deny' | null>(null);
  const [err, setErr] = useState('');
  const say = async (d: 'allow' | 'deny') => {
    if (said) return;
    setSaid(d); setErr('');
    try { await Promise.all([new Promise((r) => setTimeout(r, 420)), api('POST', `/api/threads/${p.threadId}/approve`, { itemId: p.item.id, decision: d })]); decide(p); }
    catch (e) { setSaid(null); setErr((e as Error).message || 'That didn’t go through. Try again.'); }
  };
  if (p.item.kind !== 'approval') return null;
  return (
    <article className={`askcard ${said || ''}`} style={{ ['--c' as string]: agent.color }}>
      <button className="ask-h" onClick={() => (onOpen ? onOpen() : (openAgent(agent.id), setThread(agent.id, p.threadId)))}>
        <Face shape={agent.shape} color={agent.color} size={36} state={said === 'allow' ? 'happy' : 'ask'} /><span><b>{agent.name}</b><em>{agent.role}</em></span>
      </button>
      <p>{p.item.title}</p>
      {p.item.detail && <pre>{p.item.detail}</pre>}
      <div className="ask-a">
        <button className="btn sm primary" disabled={!!said} onClick={() => void say('allow')}>{said === 'allow' ? <><Icon name="check" size={14} />Allowed</> : 'Allow once'}</button>
        <button className="btn sm ghost" disabled={!!said} onClick={() => void say('deny')}>Don’t allow</button>
      </div>
      {err && <p className="ask-err" role="alert">{err}</p>}
    </article>
  );
}

function Lane({ title, n, tone, empty, children }: { title: string; n: number; tone?: string; empty: string; children: ReactNode }) {
  return (
    <section className={`lane ${tone || ''}`}>
      <h2>{title}<span>{n || ''}</span></h2>
      <div className="lane-b">{n ? children : <p className="lane-0">{empty}</p>}</div>
    </section>
  );
}
function Job({ a, title, meta, state, onClick, right }: { a: Agent; title: string; meta: ReactNode; state?: 'work' | 'ask' | 'idle' | 'stalled'; onClick: () => void; right?: ReactNode }) {
  return (
    <button className={`job ${state || ''}`} onClick={onClick} style={{ ['--c' as string]: a.color }}>
      <Face shape={a.shape} color={a.color} size={38} state={state || 'idle'} paused={state !== 'work'} />
      <span className="job-t"><b>{title}</b><em>{meta}</em></span>{right}
    </button>
  );
}

export function WorkPage() {
  const agents = useStore((s) => s.agents);
  const threads = useStore((s) => s.threads);
  const live = useStore((s) => s.live);
  const routines = useStore((s) => s.routines);
  const channels = useStore((s) => s.channels);
  const artifacts = useStore((s) => s.artifacts);
  const seen = useStore((s) => s.ui.seen);
  const { list, decide } = usePending();
  const by = (id: string) => agents.find((a) => a.id === id);
  const go = (a: Agent, tid: string) => { openAgent(a.id); setThread(a.id, tid); };

  const running = agents.flatMap((a) => (live[a.id]?.runningThreads || []).map((tid) => ({ a, t: threads.find((x) => x.id === tid) }))).filter((r) => r.t && !live[r.a.id]?.pending);
  const stalled = agents.filter((a) => live[a.id]?.state === 'stalled');
  const show = artifacts.filter((x) => x.kind !== 'screen' && !seen[x.id] && Date.now() - x.createdAt < 7 * 86_400_000).slice(-4);
  const next = useMemo(() => routines.map((r) => ({ r, at: nextRunAt(r) })).filter((x): x is { r: typeof x.r; at: number } => !!x.at).sort((a, b) => a.at - b.at).slice(0, 6), [routines]);
  const busy = new Set(Object.values(live).flatMap((l) => l.runningThreads));
  const chan = new Set(channels.map((c) => c.threadId));
  const done = threads.filter((t) => !t.archived && !busy.has(t.id) && !chan.has(t.id) && !channels.some((c) => t.title === `#${c.name}`)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 7);
  const need = list.length + show.length + stalled.length;
  const at = (t: number) => { const d = new Date(t), today = new Date(); const day = d.toDateString() === today.toDateString() ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'long' }); return `${day} at ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`; };

  return (
    <div className="vp">
      <header className="vp-h"><h1>{need ? `${need} ${need === 1 ? 'thing needs' : 'things need'} you` : 'Nothing needs you'}</h1></header>
      <div className="lanes">
        <Lane title="Needs you" n={need} tone="ask" empty="When an agent needs a yes from you, it shows up here.">
          {list.map((p) => { const a = by(p.agentId); return a && <Ask key={p.item.id} p={p} agent={a} decide={decide} />; })}
          {show.map((x) => { const a = by(x.agentId); return a && <Job key={x.id} a={a} title={x.title} meta={`${a.name} wants to show you this`} onClick={() => showArtifact(x.id)} right={<Icon name="eye" size={15} />} />; })}
          {stalled.map((a) => <Job key={a.id} a={a} title={`${a.name} stopped with an error`} meta="Open the conversation to try again" state="stalled" onClick={() => openAgent(a.id)} />)}
        </Lane>
        <Lane title="Working" n={running.length} tone="work" empty="Nobody is working right now. Give someone a job below.">
          {running.map(({ a, t }) => <Job key={t!.id} a={a} state="work" title={t!.title} meta={<>{a.name} · <i>{live[a.id]?.label || 'working'}</i></>} onClick={() => go(a, t!.id)} />)}
        </Lane>
        <Lane title="Up next" n={next.length} empty="Routines you schedule show their next run here.">
          {next.map(({ r, at: t }) => { const a = by(r.agentId); return a && <Job key={r.id} a={a} title={r.title} meta={`${a.name} · ${at(t)}`} onClick={() => openAgent(a.id, 'routines')} />; })}
        </Lane>
        <Lane title="Done" n={done.length} empty="Finished conversations land here.">
          {done.map((t) => { const a = by(t.agentId); return a && <Job key={t.id} a={a} title={t.title} meta={`${a.name} · ${when(t.updatedAt)}`} onClick={() => go(a, t.id)} />; })}
        </Lane>
      </div>
    </div>
  );
}
