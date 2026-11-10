import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Agent, FaceState } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { api, closeFocus, openAgent, setUi, showArtifact, useStore, type Panel } from '../store.ts';
import { bounds, curve, layout } from './layout.ts';

const STATE_TEXT: Record<FaceState, string> = {
  idle: 'livre', work: 'a trabalhar', talk: 'a responder', ask: 'precisa de ti', sleep: 'a dormir', happy: 'terminou', stalled: 'parado',
};
const STATE_COLOR: Partial<Record<FaceState, string>> = { work: '#7cf0c8', talk: '#7cf0c8', ask: '#ffb04d', stalled: '#ff5d6c', happy: '#c6e86b' };

interface Cam { x: number; y: number; k: number }

export function MapView({ rightInset }: { rightInset: number }) {
  const agents = useStore((s) => s.agents);
  const teams = useStore((s) => s.teams);
  const live = useStore((s) => s.live);
  const ui = useStore((s) => s.ui);
  const artifacts = useStore((s) => s.artifacts);
  const handoffs = useStore((s) => s.handoffs);
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cam, setCam] = useState<Cam>({ x: 0, y: 0, k: 0.8 });
  const [animate, setAnimate] = useState(true);
  const [drag, setDrag] = useState<Record<string, { x: number; y: number }>>({});
  const [legend, setLegend] = useState(false);
  const portrait = size.w < 720;
  const { nodes, spots, links } = useMemo(() => layout(agents, teams, portrait), [agents, teams, portrait]);
  const pos = (id: string) => drag[id] || nodes.get(id) || { x: 0, y: 0 };
  const focus = ui.focus ? agents.find((a) => a.id === ui.focus) : null;
  const mapW = size.w - rightInset;

  useLayoutEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const first = useRef(true);
  const fit = () => {
    const b = bounds(nodes.values());
    const k = Math.max(0.35, Math.min(1.15, (mapW - 80) / (b.x1 - b.x0), (size.h - 190) / (b.y1 - b.y0)));
    setAnimate(!first.current);
    first.current = false;
    setCam({ k, x: -((b.x0 + b.x1) / 2) * k - rightInset / 2, y: -((b.y0 + b.y1) / 2) * k - 10 });
  };

  // câmara: voa até ao agente em foco, ou enquadra tudo
  useEffect(() => {
    if (!size.w) return;
    setAnimate(true);
    if (focus) {
      const p = nodes.get(focus.id);
      if (!p) return;
      const k = portrait ? 1 : 1.25;
      const sx = portrait ? 0 : -rightInset / 2;
      setCam({ k, x: -p.x * k + sx, y: -p.y * k - size.h * 0.04 });
    } else fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.id, rightInset, size.w, size.h, agents.length, teams.length]);

  // ── pan, zoom e arrastar agentes ──
  const gesture = useRef<{ kind: 'pan' | 'node'; id?: string; sx: number; sy: number; cx: number; cy: number; moved: boolean } | null>(null);
  const onDown = (e: React.PointerEvent, nodeId?: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const p = nodeId ? pos(nodeId) : { x: cam.x, y: cam.y };
    gesture.current = { kind: nodeId ? 'node' : 'pan', id: nodeId, sx: e.clientX, sy: e.clientY, cx: p.x, cy: p.y, moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
    if (!g.moved && Math.hypot(dx, dy) < 5) return;
    g.moved = true;
    setAnimate(false);
    if (g.kind === 'pan') setCam((c) => ({ ...c, x: g.cx + dx, y: g.cy + dy }));
    else if (g.id) setDrag((d) => ({ ...d, [g.id!]: { x: g.cx + dx / cam.k, y: g.cy + dy / cam.k } }));
  };
  const onUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.kind === 'node' && g.id) {
      if (g.moved) {
        const p = drag[g.id];
        if (p) void api('PATCH', `/api/agents/${g.id}`, { pos: { x: Math.round(p.x), y: Math.round(p.y) } }).then(() => setDrag((d) => { const n = { ...d }; delete n[g.id!]; return n; }));
      } else openAgent(g.id);
    } else if (!g.moved && ui.focus) closeFocus();
  };
  const onWheel = (e: React.WheelEvent) => {
    const rect = ref.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left - size.w / 2, my = e.clientY - rect.top - size.h / 2;
    const k2 = Math.max(0.35, Math.min(2.2, cam.k * Math.exp(-e.deltaY * 0.0015)));
    setAnimate(false);
    setCam({ k: k2, x: mx - ((mx - cam.x) * k2) / cam.k, y: my - ((my - cam.y) * k2) / cam.k });
  };
  const zoomBy = (f: number) => { setAnimate(true); setCam((c) => ({ ...c, k: Math.max(0.35, Math.min(2.2, c.k * f)), x: c.x * f, y: c.y * f })); };

  const worldTf = `translate(${size.w / 2 + cam.x}px, ${size.h / 2 + cam.y}px) scale(${cam.k})`;
  const running = (id: string) => (live[id]?.runningThreads.length || 0) > 0;
  const latestUnseen = (a: Agent) => artifacts.filter((x) => x.agentId === a.id && !ui.seen[x.id]).sort((x, y) => y.createdAt - x.createdAt)[0];

  return (
    <div
      ref={ref}
      className={`map ${focus ? 'is-focus' : ''}`}
      onPointerDown={(e) => onDown(e)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onWheel={onWheel}
    >
      <div className="map-grid" style={{ backgroundPosition: `${size.w / 2 + cam.x}px ${size.h / 2 + cam.y}px`, backgroundSize: `${120 * cam.k}px ${120 * cam.k}px, ${120 * cam.k}px ${120 * cam.k}px, ${24 * cam.k}px ${24 * cam.k}px, ${24 * cam.k}px ${24 * cam.k}px` }} />
      <div className="world" style={{ transform: worldTf, transition: animate ? 'transform .85s cubic-bezier(.2,.8,.2,1)' : 'none' }}>
        <svg className="links" width="1" height="1">
          <defs>
            {links.map((l) => {
              const a = pos(l.from), b = pos(l.to);
              const ca = agents.find((x) => x.id === l.from)?.color || '#888', cb = agents.find((x) => x.id === l.to)?.color || '#888';
              return (
                <linearGradient key={l.from + l.to} id={`g-${l.from}-${l.to}`} gradientUnits="userSpaceOnUse" x1={a.x} y1={a.y} x2={b.x} y2={b.y}>
                  <stop offset="0" stopColor={ca} stopOpacity=".42" /><stop offset="1" stopColor={cb} stopOpacity=".42" />
                </linearGradient>
              );
            })}
          </defs>
          {links.map((l) => {
            const d = curve(pos(l.from), pos(l.to));
            const hot = running(l.to) || running(l.from);
            const dim = focus && focus.id !== l.to && focus.id !== l.from;
            return (
              <g key={l.from + l.to} opacity={dim ? 0.18 : 1} style={{ transition: 'opacity .5s' }}>
                <path d={d} fill="none" stroke={`url(#g-${l.from}-${l.to})`} strokeWidth={hot ? 1.6 : 1} />
                {hot && [0, 1].map((i) => (
                  <circle key={i} r="2.4" fill={agents.find((x) => x.id === l.to)?.color} className="pulse">
                    <animateMotion dur="2.4s" begin={`${i * 1.2}s`} repeatCount="indefinite" path={d} keyPoints={running(l.to) ? '0;1' : '1;0'} keyTimes="0;1" calcMode="linear" />
                  </circle>
                ))}
              </g>
            );
          })}
          {handoffs.map((h) => {
            const d = curve(pos(h.from), pos(h.to), -0.08);
            const c = agents.find((x) => x.id === h.from)?.color || '#fff';
            return (
              <g key={h.id}>
                {[0, 0.12, 0.24, 0.36].map((dl, i) => (
                  <circle key={i} r={3.2 - i * 0.5} fill={c} className="handoff">
                    <animateMotion dur="1.3s" begin={`${dl}s`} fill="freeze" path={d} />
                  </circle>
                ))}
              </g>
            );
          })}
        </svg>

        {spots.map((s, si) => {
          const t = teams.find((x) => x.id === s.id)!;
          const count = agents.filter((a) => a.teamId === t.id).length;
          const chief = agents.find((a) => a.id === t.chiefId);
          const dim = focus && focus.teamId !== t.id;
          const right = s.labelSide === 'right';
          return (
            <div key={s.id} className="team-label" data-tour={si === 0 ? 'team' : undefined} style={{ left: s.x + (right ? 72 : -72), top: s.y - 34, transform: right ? 'none' : 'translateX(-100%)', textAlign: right ? 'left' : 'right', opacity: dim ? 0.15 : 1 }}>
              <div className="team-name" style={{ color: t.color }}>{t.name.toUpperCase()}</div>
              <div className="team-sub">{chief ? `Chief · ${chief.name}` : 'sem Chief'} · {count}</div>
              <button className="team-add" title={`Novo agente em ${t.name}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => setUi({ newAgent: { teamId: t.id } })}><Icon name="plus" size={11} stroke={2} /></button>
            </div>
          );
        })}

        {agents.map((a) => {
          const p = pos(a.id);
          const tourMark = a.central ? 'central' : a.id === agents.find((x) => !x.central && !teams.some((t) => t.chiefId === x.id))?.id ? 'agent' : undefined;
          const n = nodes.get(a.id);
          const l = live[a.id];
          const st: FaceState = l?.state || 'idle';
          const isFocus = focus?.id === a.id;
          const dim = focus && !isFocus;
          const size = a.central ? 132 : 120;
          const art = latestUnseen(a);
          return (
            <div key={a.id} className={`node ${isFocus ? 'focused' : ''}`} style={{ left: p.x, top: p.y, opacity: dim ? 0.28 : 1, zIndex: isFocus ? 5 : 2 }}>
              <div className="node-glow" style={{ background: `radial-gradient(circle at 50% 50%, ${a.color}${st === 'work' || st === 'talk' ? '30' : '18'}, transparent 62%)` }} />
              <div className="node-hit" data-tour={tourMark} style={{ width: size, height: size }} onPointerDown={(e) => onDown(e, a.id)} role="button" tabIndex={0} aria-label={`Abrir ${a.name}`} onKeyDown={(e) => e.key === 'Enter' && openAgent(a.id)}>
                <Face shape={a.shape} state={st} color={a.color} size={size} chief={!!n?.chief} />
              </div>
              {!isFocus && (
                <div className="node-label">
                  <b style={{ color: a.central ? 'var(--c-text)' : a.color }}>{a.name}</b>
                  <span style={{ color: STATE_COLOR[st] || 'var(--c-text-3)' }}>{l?.label || (a.central && !l?.runningThreads.length ? (agents.length > 1 ? 'tu · centro' : 'olá!') : STATE_TEXT[st])}</span>
                </div>
              )}
              {!!l?.pending && <span className="node-badge" title="Precisa de ti">{l.pending}</span>}
              {l?.bubble && (st === 'work' || st === 'talk') && !isFocus && <div className="node-bubble">{l.bubble}</div>}
              {art && !isFocus && (
                <button className="node-art" onPointerDown={(e) => e.stopPropagation()} onClick={() => showArtifact(art.id)}>
                  <Icon name="eye" size={13} /> <span><b>{a.name}</b> quer mostrar-te <i>{art.title}</i></span>
                </button>
              )}
            </div>
          );
        })}

        {focus && <Tray agent={focus} at={pos(focus.id)} />}
      </div>

      {focus && <Portrait agent={focus} />}

      <div className="map-ctl" onPointerDown={(e) => e.stopPropagation()}>
        <button onClick={() => setLegend((v) => !v)} className={legend ? 'on' : ''}><Icon name="info" size={14} /> Legenda</button>
        <i />
        <button onClick={() => zoomBy(1 / 1.2)} aria-label="Afastar"><Icon name="zoomOut" size={14} /></button>
        <button onClick={() => zoomBy(1.2)} aria-label="Aproximar"><Icon name="zoomIn" size={14} /></button>
        <button onClick={fit}>Enquadrar</button>
        {legend && (
          <div className="legend">
            {(['work', 'ask', 'happy', 'stalled', 'idle'] as FaceState[]).map((s) => (
              <div key={s}><i style={{ background: STATE_COLOR[s] || '#726c61', boxShadow: `0 0 8px ${STATE_COLOR[s] || 'transparent'}` }} />{STATE_TEXT[s]}</div>
            ))}
            <div><Icon name="crown" size={12} />Chief da equipa</div>
            <div><span className="legend-dot" />partículas: trabalho a passar entre agentes</div>
          </div>
        )}
      </div>
    </div>
  );
}

const TOOLS: { id: Panel; label: string; icon: IconName }[] = [
  { id: 'chat', label: 'Chat', icon: 'chat' },
  { id: 'shown', label: 'Mostrou', icon: 'eye' },
  { id: 'files', label: 'Ficheiros', icon: 'folder' },
  { id: 'routines', label: 'Rotinas', icon: 'clock' },
  { id: 'context', label: 'Contexto', icon: 'gauge' },
  { id: 'sheet', label: 'Ficha', icon: 'sliders' },
];

function Tray({ agent, at }: { agent: Agent; at: { x: number; y: number } }) {
  const ui = useStore((s) => s.ui);
  const artifacts = useStore((s) => s.artifacts.filter((x) => x.agentId === agent.id).length);
  const routines = useStore((s) => s.routines.filter((r) => r.agentId === agent.id && r.enabled).length);
  const threads = useStore((s) => s.threads.filter((t) => t.agentId === agent.id).length);
  const count: Partial<Record<Panel, number>> = { shown: artifacts, routines, chat: threads };
  const active = ui.panel || (ui.chatOpen && !ui.stage ? 'chat' : null);
  return (
    <div className="tray" data-tour="tray" style={{ left: at.x, top: at.y + 92 }} onPointerDown={(e) => e.stopPropagation()}>
      {TOOLS.map((t) => (
        <button
          key={t.id}
          className={active === t.id ? 'on' : ''}
          onClick={() => t.id === 'chat' ? setUi({ panel: null, stage: null, chatOpen: true }) : setUi((u) => ({ panel: u.panel === t.id ? null : t.id, stage: null, chatOpen: true }))}
        >
          <span className="tray-ic"><Icon name={t.icon} size={19} stroke={1.6} />{!!count[t.id] && <em>{count[t.id]}</em>}</span>
          {t.label}
        </button>
      ))}
    </div>
  );
}

function Portrait({ agent }: { agent: Agent }) {
  const l = useStore((s) => s.live[agent.id]);
  const team = useStore((s) => s.teams.find((t) => t.id === agent.teamId));
  const engines = useStore((s) => s.engines);
  const st = l?.state || 'idle';
  const eng = engines.find((e) => e.id === agent.engine);
  const model = eng?.models.find((m) => m.id === agent.model)?.name || agent.model;
  return (
    <div className="portrait" onPointerDown={(e) => e.stopPropagation()}>
      <button className="back-link" onClick={closeFocus}><Icon name="back" size={14} /> Mapa da equipa <kbd>esc</kbd></button>
      <div className="portrait-body">
        <h1>{agent.name}</h1>
        <div className="role" style={{ color: agent.color }}>{agent.central ? 'AGENTE CENTRAL' : `${team && team.chiefId === agent.id ? 'CHIEF · ' : ''}${(team?.name || agent.role).toUpperCase()}`}</div>
        <p>{agent.tagline || agent.role}</p>
        <div className="state" style={{ color: STATE_COLOR[st] || 'var(--c-text-3)' }}><i style={{ background: STATE_COLOR[st] || 'var(--c-text-3)' }} />{l?.label || STATE_TEXT[st]}</div>
        <div className="engine">{eng?.name || agent.engine} · {model}</div>
      </div>
    </div>
  );
}
