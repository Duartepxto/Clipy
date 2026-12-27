// "A trabalhar" na barra de cima (como as Active Threads do Orbit): todas as conversas a
// correr, de todos os agentes, com o que estão a fazer, e um clique para abrir ou parar.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Item } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, openAgent, setThread, useStore } from '../store.ts';

export function ActiveWork() {
  const live = useStore((s) => s.live);
  const agents = useStore((s) => s.agents);
  const threads = useStore((s) => s.threads);
  const [open, setOpen] = useState(false);
  const [requests, setRequests] = useState<{ threadId: string; agentId: string; item: Item }[]>([]);
  const [error, setError] = useState('');
  const pendingCount = Object.values(live).reduce((total, entry) => total + entry.pending, 0);
  useEffect(() => {
    if (!open || !pendingCount) { setRequests([]); return; }
    let active = true;
    const refresh = async () => {
      try {
        const data = await api<typeof requests>('GET', '/api/pending');
        if (active) { setRequests(data); setError(''); }
      } catch (e) { if (active) setError((e as Error).message); }
    };
    void refresh();
    const timer = setInterval(refresh, 2500);
    return () => { active = false; clearInterval(timer); };
  }, [open, pendingCount]);
  async function decide(threadId: string, itemId: string, decision: 'allow' | 'deny') {
    try {
      await api('POST', `/api/threads/${threadId}/approve`, { itemId, decision });
      setRequests((list) => list.filter((r) => r.item.id !== itemId));
    } catch (e) { setError((e as Error).message); }
  }
  const ref = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => agents.flatMap((a) => (live[a.id]?.runningThreads || []).map((tid) => ({ a, tid, t: threads.find((x) => x.id === tid), l: live[a.id] }))), [agents, live, threads]);
  useEffect(() => {
    const show = () => { if (rows.length) setOpen(true); };
    window.addEventListener('clipy:show-active-work', show);
    return () => window.removeEventListener('clipy:show-active-work', show);
  }, [rows.length]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    addEventListener('pointerdown', down, true); addEventListener('keydown', key);
    return () => { removeEventListener('pointerdown', down, true); removeEventListener('keydown', key); };
  }, [open]);
  useEffect(() => { if (!rows.length) setOpen(false); }, [rows.length]);
  if (!rows.length) return null;
  const asking = rows.filter((r) => r.l?.state === 'ask').length;
  return (
    <div className="aw" ref={ref}>
      <button className={`aw-pill ${asking ? 'ask' : ''} ${open ? 'on' : ''}`} onClick={() => setOpen((v) => !v)} title="Conversations at work">
        <span className="aw-faces">{rows.slice(0, 3).map((r) => <i key={r.tid} style={{ background: r.a.color }} />)}</span>
        <span className="aw-label">{[rows.length > asking && `${rows.length - asking} working`, asking && `${asking} waiting`].filter(Boolean).join(' · ')}</span>
      </button>
      {open && (
        <div className="aw-pop" role="dialog" aria-label="Working now">
          <span className="aw-h">Working now</span>
          {error && <p role="alert">{error}</p>}
          {requests.map(({ threadId, agentId, item }) => item.kind === 'approval' && (
            <div className="card approval pending" key={item.id}>
              <div className="card-k">Clipy · {agents.find((a) => a.id === agentId)?.name}</div>
              <div className="card-t">{item.title}</div>
              {item.detail && <pre className="card-pre">{item.detail}</pre>}
              <div className="card-actions">
                <button className="btn primary" onClick={() => void decide(threadId, item.id, 'allow')}>Approve</button>
                <button className="btn ghost" onClick={() => void decide(threadId, item.id, 'deny')}>Deny</button>
              </div>
            </div>
          ))}
          {rows.map(({ a, tid, t, l }) => (
            <div key={tid} className="aw-row">
              <button className="aw-main" onClick={() => { openAgent(a.id); setThread(a.id, tid); setOpen(false); }}>
                <Face shape={a.shape} color={a.color} size={30} state={l?.state || 'work'} />
                <span><b>{a.name}<em> · {l?.state === 'ask' ? 'needs you' : l?.label || l?.bubble || 'working…'}</em></b><small>{t?.title || 'conversation'}</small></span>
              </button>
              <button className="aw-stop" title="Stop" onClick={() => void api('POST', `/api/threads/${tid}/stop`)}><Icon name="stopCircle" size={15} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
