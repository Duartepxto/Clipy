// "A trabalhar" na barra de cima (como as Active Threads do Orbit): todas as conversas a
// correr, de todos os agentes, com o que estão a fazer, e um clique para abrir ou parar.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, openAgent, setThread, useStore } from '../store.ts';

export function ActiveWork() {
  const live = useStore((s) => s.live);
  const agents = useStore((s) => s.agents);
  const threads = useStore((s) => s.threads);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => agents.flatMap((a) => (live[a.id]?.runningThreads || []).map((tid) => ({ a, tid, t: threads.find((x) => x.id === tid), l: live[a.id] }))), [agents, live, threads]);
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
      <button className={`aw-pill ${asking ? 'ask' : ''} ${open ? 'on' : ''}`} onClick={() => setOpen((v) => !v)} title="Conversas a trabalhar">
        <span className="aw-faces">{rows.slice(0, 3).map((r) => <i key={r.tid} style={{ background: r.a.color }} />)}</span>
        {rows.length} a trabalhar{asking ? ` · ${asking} à espera` : ''}
      </button>
      {open && (
        <div className="aw-pop" role="dialog" aria-label="A trabalhar agora">
          <span className="aw-h">A trabalhar agora</span>
          {rows.map(({ a, tid, t, l }) => (
            <div key={tid} className="aw-row">
              <button className="aw-main" onClick={() => { openAgent(a.id); setThread(a.id, tid); setOpen(false); }}>
                <Face shape={a.shape} color={a.color} size={30} state={l?.state || 'work'} />
                <span><b>{a.name}<em> · {l?.state === 'ask' ? 'precisa de ti' : l?.label || l?.bubble || 'a trabalhar…'}</em></b><small>{t?.title || 'conversa'}</small></span>
              </button>
              <button className="aw-stop" title="Parar" onClick={() => void api('POST', `/api/threads/${tid}/stop`)}><Icon name="stopCircle" size={15} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
