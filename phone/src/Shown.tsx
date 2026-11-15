// O que os agentes te mostraram (ficheiros, imagens, páginas) e o ecrã do computador ao vivo.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Agent, Artifact } from '../../shared/types.ts';
import { Face } from '../../app/src/ui/Face.tsx';
import { BackBtn, Icon } from './ui.tsx';
import { TabBar } from './Tabs.tsx';
import { agentOf, call, open, token, useStore } from './store.ts';

const I = {
  screen: 'M3.5 5h17v11h-17z M9 20h6 M12 16v4',
  file: 'M6 3.5h8l4 4v13H6z M14 3.5v4h4',
  globe: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M3.5 12h17 M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z',
  x: 'M6 6l12 12 M18 6L6 18',
  pause: 'M8 5v14 M16 5v14',
  play: 'M7 4.5v15l12-7.5z',
  fit: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',
};
const fileName = (a: Artifact) => a.path?.split(/[\\/]/).pop() || '';
export const rawSrc = (a: Artifact) => `./api/artifacts/${a.id}/raw/${encodeURIComponent(fileName(a))}?token=${encodeURIComponent(token() || '')}`;
const isImg = (a: Artifact) => a.kind === 'file' && (/^image\//.test(a.mime || '') || /\.(png|jpe?g|gif|webp|svg)$/i.test(a.path || ''));
const kindOf = (a: Artifact) => (a.kind === 'screen' ? 'ecrã ao vivo' : a.kind === 'url' ? 'página' : (fileName(a).split('.').pop() || 'ficheiro').toUpperCase());
const when = (t: number) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return new Date(t).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' });
};

/** Abre um artefacto: ficheiro no visualizador, página no navegador, ecrã ao vivo. */
export function useOpenArtifact() {
  const [art, setArt] = useState<Artifact | null>(null);
  const go = (a: Artifact) => {
    if (a.kind === 'url' && a.url) { window.open(a.url, '_blank', 'noopener'); return; }
    if (a.kind === 'screen') { open({ kind: 'screen' }); return; }
    setArt(a);
  };
  const sheet = art ? <Viewer art={art} onClose={() => setArt(null)} /> : null;
  return { go, sheet };
}

export function Viewer({ art, onClose }: { art: Artifact; onClose: () => void }) {
  const src = rawSrc(art);
  return (
    <div className="sheet" role="dialog" aria-label={art.title}>
      <header className="bar">
        <button className="back" onClick={onClose} aria-label="Fechar"><Icon d={I.x} size={22} /></button>
        <div className="bar-t"><b>{art.title}</b><span>{fileName(art)}</span></div>
        <a className="icon-btn" href={src} target="_blank" rel="noreferrer" aria-label="Abrir à parte"><Icon d="M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6" size={19} /></a>
      </header>
      <div className={`viewer ${isImg(art) ? 'img' : ''}`}>{isImg(art) ? <img src={src} alt={art.title} /> : <iframe title={art.title} src={src} sandbox="allow-scripts" />}</div>
    </div>
  );
}

// ── a galeria ──
export function Shown() {
  const arts = useStore((s) => s.artifacts);
  const agents = useStore((s) => s.agents);
  const s = useStore((x) => x);
  const [who, setWho] = useState<string>('all');
  const { go, sheet } = useOpenArtifact();
  const list = useMemo(() => [...arts].filter((a) => a.kind !== 'screen').sort((a, b) => b.createdAt - a.createdAt), [arts]);
  const people = useMemo(() => agents.filter((a) => list.some((x) => x.agentId === a.id)), [agents, list]);
  const shown = who === 'all' ? list : list.filter((a) => a.agentId === who);
  return (
    <div className="screen">
      <header className="bar"><BackBtn /><div className="bar-t"><b>Mostrado</b><span>o que os agentes te quiseram mostrar</span></div></header>
      <div className="scroll pad">
        <button className="live-card" onClick={() => open({ kind: 'screen' })}>
          <span className="lc-ic"><Icon d={I.screen} size={22} /></span>
          <span className="lc-t"><b>Ecrã do computador</b><span>Vê ao vivo o que os agentes estão a fazer</span></span>
          <i className="lc-dot" />
        </button>
        {people.length > 1 && (
          <div className="chips" role="tablist">
            <button className={who === 'all' ? 'on' : ''} onClick={() => setWho('all')}>Todos <em>{list.length}</em></button>
            {people.map((a) => (
              <button key={a.id} className={who === a.id ? 'on' : ''} onClick={() => setWho(a.id)} style={{ ['--c' as string]: a.color }}>
                <i />{a.name} <em>{list.filter((x) => x.agentId === a.id).length}</em>
              </button>
            ))}
          </div>
        )}
        {!shown.length && (
          <div className="shown-empty">
            <Face shape="clip" color="#f1e7d0" size={72} state="idle" />
            <p>Ainda ninguém te mostrou nada. Quando um agente acabar um trabalho e o quiser mostrar (um ficheiro, uma imagem, uma página), aparece aqui.</p>
          </div>
        )}
        <div className="shown-grid">
          {shown.map((a, i) => <Tile key={a.id} art={a} agent={agentOf(s, a.agentId)} onOpen={() => go(a)} i={i} />)}
        </div>
      </div>
      <TabBar />
      {sheet}
    </div>
  );
}

function Tile({ art, agent, onOpen, i }: { art: Artifact; agent: Agent | null; onOpen: () => void; i: number }) {
  const img = isImg(art);
  return (
    <button className={`tile ${img ? 'has-img' : ''}`} onClick={onOpen} style={{ animationDelay: `${Math.min(i, 12) * 30}ms`, ['--c' as string]: agent?.color || '#999' }}>
      <span className="tile-pic">
        {img ? <img src={rawSrc(art)} alt="" loading="lazy" /> : <span className="tile-ic"><Icon d={art.kind === 'url' ? I.globe : I.file} size={26} /><em>{kindOf(art)}</em></span>}
        {art.look && <i className="tile-look">para ti</i>}
      </span>
      <span className="tile-t"><b>{art.title}</b><span>{agent?.name || 'Agente'} · {when(art.createdAt)}</span></span>
    </button>
  );
}

// ── o ecrã ao vivo ──
export function ScreenLive() {
  const [src, setSrc] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [fps, setFps] = useState(0);
  const agents = useStore((s) => s.agents);
  const live = useStore((s) => s.live);
  const working = useMemo(() => agents.filter((a) => ['work', 'talk', 'ask'].includes(live[a.id]?.state || '')), [agents, live]);
  const urlRef = useRef<string | null>(null);
  useEffect(() => {
    if (paused) return;
    let on = true;
    let n = 0;
    const t0 = performance.now();
    (async () => {
      while (on) {
        if (document.hidden) { await new Promise((r) => setTimeout(r, 800)); continue; }
        try {
          const r = await fetch('./p/screen', { headers: { Authorization: `Bearer ${token() || ''}` }, cache: 'no-store' });
          if (!r.ok) { const j = await r.json().catch(() => ({})); setErr(j.error || 'Não consegui ver o ecrã.'); await new Promise((x) => setTimeout(x, 4000)); continue; }
          const url = URL.createObjectURL(await r.blob());
          if (!on) { URL.revokeObjectURL(url); break; }
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          urlRef.current = url;
          setSrc(url); setErr(null);
          n++; setFps(n / ((performance.now() - t0) / 1000));
        } catch { setErr('Sem ligação ao computador.'); await new Promise((x) => setTimeout(x, 3000)); }
        await new Promise((x) => setTimeout(x, 350));
      }
    })();
    return () => { on = false; };
  }, [paused]);
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);
  return (
    <div className="screen screen-live">
      <header className="bar">
        <BackBtn />
        <div className="bar-t"><b>Ecrã do computador</b><span>{err ? 'parado' : paused ? 'em pausa' : src ? `ao vivo · ${fps.toFixed(1)} imagens/s` : 'a ligar…'}</span></div>
        <button className="icon-btn" onClick={() => setZoom((z) => !z)} aria-label={zoom ? 'Ajustar ao ecrã' : 'Tamanho real'}><Icon d={I.fit} size={19} /></button>
        <button className="icon-btn" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Continuar' : 'Pausa'}><Icon d={paused ? I.play : I.pause} size={19} /></button>
      </header>
      <div className={`sl-view ${zoom ? 'zoom' : ''}`}>
        {src && <img src={src} alt="Ecrã do computador" onDoubleClick={() => setZoom((z) => !z)} />}
        {!src && !err && <div className="sl-wait"><span className="spin" />A pedir o ecrã ao computador…</div>}
        {err && (
          <div className="sl-err">
            <Icon d={I.screen} size={34} />
            <p>{err}</p>
            {!src && <button className="btn" onClick={() => void call('GET', '/p/me').then(() => { setErr(null); setPaused(true); setTimeout(() => setPaused(false), 50); })}>Tentar outra vez</button>}
          </div>
        )}
      </div>
      {!!working.length && (
        <div className="sl-who">
          {working.slice(0, 4).map((a) => <span key={a.id}><Face shape={a.shape} color={a.color} size={26} state="work" />{a.name}</span>)}
          <em>{working.length === 1 ? 'está a trabalhar' : 'estão a trabalhar'}</em>
        </div>
      )}
    </div>
  );
}
