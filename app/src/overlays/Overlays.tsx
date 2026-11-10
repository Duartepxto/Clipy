import { useEffect, useMemo, useRef, useState } from 'react';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { api, openAgent, openChannel, setThread, setUi, showArtifact, useStore } from '../store.ts';
import { startTour } from './Tour.tsx';

// ── ⌘K: procurar qualquer coisa ──
interface Hit { id: string; icon?: IconName; face?: { shape: string; color: string }; title: string; sub: string; run: () => void }

export function Palette() {
  const agents = useStore((s) => s.agents);
  const threads = useStore((s) => s.threads);
  const artifacts = useStore((s) => s.artifacts);
  const teams = useStore((s) => s.teams);
  const channels = useStore((s) => s.channels);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const close = () => setUi({ palette: false });
  const hits = useMemo<Hit[]>(() => {
    const t = q.trim().toLowerCase();
    const m = (s: string) => !t || s.toLowerCase().includes(t);
    const out: Hit[] = [];
    for (const c of channels) if (m(`#${c.name} canal`)) out.push({ id: c.id, icon: 'chat', title: `#${c.name}`, sub: 'canal', run: () => openChannel(c.id) });
    for (const a of agents) if (m(a.name + ' ' + a.role)) out.push({ id: a.id, face: a, title: a.name, sub: a.role, run: () => openAgent(a.id) });
    for (const th of [...threads].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40)) {
      const a = agents.find((x) => x.id === th.agentId);
      if (a && m(th.title)) out.push({ id: th.id, icon: 'chat', title: th.title, sub: `conversa com ${a.name}`, run: () => { openAgent(a.id); setThread(a.id, th.id); } });
    }
    for (const ar of artifacts) if (m(ar.title)) out.push({ id: ar.id, icon: 'eye', title: ar.title, sub: `mostrado por ${agents.find((x) => x.id === ar.agentId)?.name}`, run: () => showArtifact(ar.id) });
    const actions: Hit[] = [
      { id: 'new', icon: 'plus', title: 'Novo agente', sub: 'ação', run: () => setUi({ newAgent: { teamId: null } }) },
      { id: 'team', icon: 'users', title: 'Nova equipa', sub: 'ação', run: () => setUi({ newAgent: { teamId: '__new' } }) },
      { id: 'chan', icon: 'chat', title: 'Novo canal', sub: 'ação', run: () => setUi({ newChannel: true, newAgent: null, settings: false }) },
      { id: 'settings', icon: 'gear', title: 'Definições', sub: 'ação', run: () => setUi({ settings: true }) },
      { id: 'engines', icon: 'retry', title: 'Procurar engines outra vez', sub: 'ação', run: () => void api('POST', '/api/engines/refresh') },
      { id: 'tour', icon: 'sparkle', title: 'Ver o tour do Clipy', sub: 'ação', run: startTour },
    ];
    out.push(...actions.filter((a) => m(a.title)));
    for (const tm of teams) if (t && m(tm.name)) { const c = agents.find((a) => a.id === tm.chiefId); if (c) out.push({ id: tm.id, icon: 'users', title: tm.name, sub: 'equipa', run: () => openAgent(c.id) }); }
    return out.slice(0, 30);
  }, [q, agents, threads, artifacts, teams, channels]);
  useEffect(() => setSel(0), [q]);
  return (
    <div className="scrim" onPointerDown={close}>
      <div className="palette" onPointerDown={(e) => e.stopPropagation()}>
        <div className="pal-input"><Icon name="search" size={16} /><input autoFocus placeholder="Procurar agentes, conversas, coisas mostradas…" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
            else if (e.key === 'Enter' && hits[sel]) { hits[sel].run(); close(); }
            else if (e.key === 'Escape') close();
          }} /><kbd>esc</kbd></div>
        <div className="pal-list">
          {hits.map((h, i) => (
            <button key={h.id} className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={() => { h.run(); close(); }}>
              {h.face ? <Face shape={h.face.shape as never} color={h.face.color} size={26} paused /> : <span className="pal-ic"><Icon name={h.icon!} size={15} /></span>}
              <b>{h.title}</b><span>{h.sub}</span>
            </button>
          ))}
          {!hits.length && <div className="hint pad">Nada encontrado.</div>}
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
  const asking = agents.filter((a) => live[a.id]?.pending);
  const stalled = agents.filter((a) => live[a.id]?.state === 'stalled');
  const unseen = artifacts.filter((a) => !seen[a.id]).sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
  const empty = !asking.length && !proposals.length && !unseen.length && !stalled.length;
  const openThread = (agentId: string) => {
    openAgent(agentId);
    const t = live[agentId]?.runningThreads[0];
    if (t) setThread(agentId, t);
  };
  return (
    <div className="inbox" ref={ref}>
      <div className="inbox-h">Precisa de ti</div>
      {empty && <div className="inbox-empty"><Face shape="clip" color="#e6e8eb" size={60} state="happy" /><span>Tudo tratado.</span></div>}
      {asking.map((a) => (
        <button key={a.id} onClick={() => openThread(a.id)}><Face shape={a.shape} color={a.color} size={30} state="ask" /><span><b>{a.name}</b> pede aprovação{live[a.id].pending > 1 ? ` (${live[a.id].pending})` : ''}</span></button>
      ))}
      {proposals.map((p) => { const a = agents.find((x) => x.id === p.agentId); return a && (
        <button key={p.id} onClick={() => { openAgent(a.id); setThread(a.id, p.threadId); }}><Face shape={a.shape} color={a.color} size={30} /><span><b>{a.name}</b> propõe {p.agents.length} {p.agents.length === 1 ? 'agente' : 'agentes'}</span></button>
      ); })}
      {stalled.map((a) => (
        <button key={a.id} onClick={() => openAgent(a.id)}><Face shape={a.shape} color={a.color} size={30} state="stalled" /><span><b>{a.name}</b> parou com um erro</span></button>
      ))}
      {unseen.map((ar) => { const a = agents.find((x) => x.id === ar.agentId); return a && (
        <button key={ar.id} onClick={() => showArtifact(ar.id)}><Face shape={a.shape} color={a.color} size={30} /><span><b>{a.name}</b> quer mostrar-te <i>{ar.title}</i></span></button>
      ); })}
    </div>
  );
}

// ── Definições gerais ──
export function Settings() {
  const profile = useStore((s) => s.profile);
  const engines = useStore((s) => s.engines);
  const host = useStore((s) => s.host);
  const [name, setName] = useState(profile.name);
  const [checking, setChecking] = useState(false);
  return (
    <aside className="column settings">
      <header className="col-head"><b className="col-h">Definições</b><span className="grow" /><button className="icon-btn" onClick={() => setUi({ settings: false })} aria-label="Fechar"><Icon name="x" size={15} /></button></header>
      <div className="col-body pad">
        <label className="field"><span>O teu nome</span><input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== profile.name && void api('PATCH', '/api/profile', { name })} /></label>
        <div className="field">
          <span>Engines</span>
          {engines.map((e) => (
            <div key={e.id} className="set-row"><Icon name={e.installed ? 'check' : 'info'} size={14} className={e.installed ? 'ok' : 'err'} /><b>{e.name}</b><span>{e.installed ? `v${e.version} · ${e.models.length - 1} modelos` : 'não instalado'}</span></div>
          ))}
          <button className="btn sm" disabled={checking} onClick={async () => { setChecking(true); try { await api('POST', '/api/engines/refresh'); } finally { setChecking(false); } }}>{checking ? 'A procurar…' : 'Procurar outra vez'}</button>
        </div>
        <div className="field"><span>Atalhos</span>
          <div className="set-row"><kbd>Ctrl/⌘ K</kbd><span>procurar qualquer coisa</span></div>
          <div className="set-row"><kbd>Ctrl/⌘ N</kbd><span>novo agente</span></div>
          <div className="set-row"><kbd>Esc</kbd><span>voltar ao mapa</span></div>
        </div>
        <div className="field"><span>Ajuda</span><button className="btn sm" onClick={startTour}>Ver o tour do Clipy outra vez</button></div>
        <div className="field"><span>Sobre</span>
          <p className="hint">Clipy v{host.version} · os dados ficam em <code>{host.home}{host.platform === 'win32' ? '\\' : '/'}.clipy</code> e as pastas dos agentes em <code>Clipy</code>. Nada sai do teu computador além do que as próprias engines enviam aos seus fornecedores.</p>
        </div>
      </div>
    </aside>
  );
}
