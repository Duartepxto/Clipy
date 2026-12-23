import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Agent, FaceState } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, closeFocus, getState, LIVE_PANELS, openAgent, openChannel, openTeam, setUi, showArtifact, useStore } from '../store.ts';
import { AgentHub, focusLayout, Revolver } from '../agent/Revolver.tsx';
import { SettingsHub } from './SettingsHub.tsx';
import { Sky } from '../ui/Sky.tsx';
import { FlowsCanvas } from './FlowsCanvas.tsx';
import { bounds, layout, line } from './layout.ts';

const STATE_TEXT: Record<FaceState, string> = {
  idle: 'free', work: 'working', talk: 'replying', ask: 'needs you', sleep: 'asleep', happy: 'done', stalled: 'stopped',
};
const STATE_COLOR: Partial<Record<FaceState, string>> = { work: '#7cf0c8', talk: '#7cf0c8', ask: '#ffb04d', stalled: '#ff5d6c', happy: '#c6e86b' };

/** Ligação reta entre dois personagens, que pára antes de tocar nas figuras e nos nomes. */
const between = (a: { x: number; y: number }, b: { x: number; y: number }, lk = 1, ra?: number) => {
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
  // por baixo de cada figura está o nome: quem sai para baixo começa mais longe
  const from = ra ?? 52 + 54 * lk * Math.max(0, uy) ** 2, to = 52 + 54 * lk * Math.max(0, -uy) ** 2;
  return d < from + to ? '' : line({ x: a.x + ux * from, y: a.y + uy * from }, { x: b.x - ux * to, y: b.y - uy * to });
};
/** Brilho que se apaga sem deixar aresta. */
const glow = (c: string, a: number) => `radial-gradient(closest-side, ${[[1, 0], [0.6, 35], [0.22, 65], [0, 100]].map(([k, at]) => `color-mix(in srgb, ${c} ${(a * k * 100).toFixed(1)}%, transparent) ${at}%`).join(', ')})`;

interface Cam { x: number; y: number; k: number }

export function MapView({ rightInset }: { rightInset: number }) {
  const agents = useStore((s) => s.agents);
  const teams = useStore((s) => s.teams);
  const live = useStore((s) => s.live);
  const ui = useStore((s) => s.ui);
  const artifacts = useStore((s) => s.artifacts);
  const flows = useStore((s) => s.flows);
  const call = useStore((s) => s.call);
  const theme = useStore((s) => s.settings.theme);
  const reduceMotion = useStore((s) => s.settings.reduceMotion);
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cam, setCam] = useState<Cam>({ x: 0, y: 0, k: 0.8 });
  const [animate, setAnimate] = useState(true);
  const [drag, setDrag] = useState<Record<string, { x: number; y: number }>>({});
  const [legend, setLegend] = useState(false);
  // o anel só aparece quando a câmara acaba de chegar ao agente
  // (só na chegada a um agente; depois o anel fica sempre, mesmo que a câmara se mexa)
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    setArrived(false);
    if (!ui.focus) return;
    const t = setTimeout(() => setArrived(true), 650);
    return () => clearTimeout(t);
  }, [ui.focus]);
  const portrait = size.w < 720;
  const { nodes, spots, links } = useMemo(() => layout(agents, teams, portrait), [agents, teams, portrait]);
  const posAgent = (id: string) => drag[id] || nodes.get(id) || { x: 0, y: 0 };
  const channels = useStore((s) => s.channels);
  // cada canal fica no meio dos seus membros, afastado dos agentes
  const chPos: Record<string, { x: number; y: number }> = {};
  const taken: { x: number; y: number }[] = [];
  for (const c of channels) {
    const ms = c.memberIds.filter((m) => nodes.has(m) || drag[m]);
    if (ms.length < 2) continue;
    let x = ms.reduce((a, m) => a + posAgent(m).x, 0) / ms.length, y = ms.reduce((a, m) => a + posAgent(m).y, 0) / ms.length;
    // procura em espiral o sítio livre mais perto, a contar com os nomes por baixo das figuras
    const free = (px: number, py: number) => [...nodes.values()].every((n) => { const q = posAgent(n.id); return Math.abs(q.x - px) > 128 || py < q.y - 128 || py > q.y + 172; }) && taken.every((t) => Math.hypot(t.x - px, t.y - py) > 130);
    for (let i = 0, cx = x, cy = y; i < 160 && !free(x, y); i++) { const r = 14 * Math.sqrt(i) * 1.6, an = i * 2.4 - Math.PI / 2; x = cx + Math.cos(an) * r; y = cy + Math.sin(an) * r; }
    chPos[c.id] = { x, y };
    taken.push({ x, y });
  }
  const pos = (id: string) => chPos[id] || posAgent(id);
  const focus = ui.focus ? agents.find((a) => a.id === ui.focus) : null;
  const mapW = size.w - rightInset;
  // uma ferramenta viva ocupa o lugar do agente e do revólver; o agente vai para o canto do painel
  const livePanel = !!ui.panel && LIVE_PANELS.has(ui.panel) && !ui.stage;
  const panelOpen = false;
  const fl = focusLayout(mapW, size.h, panelOpen);
  // órbita pequena: a figura e o nome encolhem para caberem dentro dela
  const tight = Math.min(mapW / 2 - 150, size.h / 2 - 64) < 190;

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
      const k = portrait ? 0.9 : fl.compact ? 0.7 : 1;
      // o agente (com o revólver) fica no meio do mapa, ou à esquerda quando há um painel aberto
      // nas definições num mapa estreito, o Clipy sobe para as secções caberem por baixo
      const up = size.h * 0.02;
      setCam({ k, x: (portrait ? 0 : fl.x - size.w / 2) - p.x * k, y: -p.y * k - up });
    } else fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.id, ui.settings, rightInset, size.w, size.h, agents.length, teams.length, fl.x, fl.compact]);

  // ── pan, zoom e arrastar agentes ──
  // arrastar o Chief leva a equipa inteira com o mesmo movimento; um membro mexe-se sozinho
  const gesture = useRef<{ kind: 'pan' | 'node'; id?: string; sx: number; sy: number; cx: number; cy: number; moved: boolean; group?: { id: string; x: number; y: number }[] } | null>(null);
  const onDown = (e: React.PointerEvent, nodeId?: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const p = nodeId ? pos(nodeId) : { x: cam.x, y: cam.y };
    const nd = nodeId ? nodes.get(nodeId) : undefined;
    const team = nd?.teamId ? teams.find((t) => t.id === nd.teamId) : undefined;
    const leads = !!nodeId && !!team && spots.some((s) => s.id === team.id && s.chiefId === nodeId);
    const group = leads ? agents.filter((a) => a.teamId === team!.id).map((a) => ({ id: a.id, ...pos(a.id) })) : undefined;
    gesture.current = { kind: nodeId ? 'node' : 'pan', id: nodeId, sx: e.clientX, sy: e.clientY, cx: p.x, cy: p.y, moved: false, group };
  };
  const onMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
    if (!g.moved && Math.hypot(dx, dy) < 5) return;
    g.moved = true;
    setAnimate(false);
    if (g.kind === 'pan') setCam((c) => ({ ...c, x: g.cx + dx, y: g.cy + dy }));
    else if (g.group) setDrag((d) => ({ ...d, ...Object.fromEntries(g.group!.map((m) => [m.id, { x: m.x + dx / cam.k, y: m.y + dy / cam.k }])) }));
    else if (g.id) setDrag((d) => ({ ...d, [g.id!]: { x: g.cx + dx / cam.k, y: g.cy + dy / cam.k } }));
  };
  const onUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.kind === 'node' && g.id) {
      if (g.moved) {
        // grava a posição de cada um que se mexeu (o Chief e, se for o caso, a equipa)
        for (const id of g.group ? g.group.map((m) => m.id) : [g.id]) {
          const p = drag[id];
          if (p) void api('PATCH', `/api/agents/${id}`, { pos: { x: Math.round(p.x), y: Math.round(p.y) } }).then(() => setDrag((d) => { const n = { ...d }; delete n[id]; return n; }));
        }
      } else openAgent(g.id);
    } else if (!g.moved && ui.focus) closeFocus();
  };
  // roda do rato e pinça (Ctrl) aproximam; dois dedos no trackpad movem o mapa
  const onWheel = (e: React.WheelEvent) => {
    const mouseWheel = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 90 && Number.isInteger(e.deltaY));
    setAnimate(false);
    if (e.ctrlKey || e.metaKey || mouseWheel) {
      const rect = ref.current!.getBoundingClientRect();
      const mx = e.clientX - rect.left - size.w / 2, my = e.clientY - rect.top - size.h / 2;
      const speed = e.ctrlKey ? 0.01 : 0.0015;
      setCam((c) => {
        const k2 = Math.max(0.3, Math.min(2.4, c.k * Math.exp(-e.deltaY * speed)));
        return { k: k2, x: mx - ((mx - c.x) * k2) / c.k, y: my - ((my - c.y) * k2) / c.k };
      });
    } else setCam((c) => ({ ...c, x: c.x - e.deltaX, y: c.y - e.deltaY }));
  };

  // teclado: setas movem, + − aproximam, 0 enquadra tudo
  const kb = useRef({ fit: () => {}, zoomBy: (_f: number) => {}, pan: (_dx: number, _dy: number) => {} });
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (getState().ui.focus && e.key.startsWith('Arrow')) return;
      const step = e.shiftKey ? 240 : 90;
      if (e.key === 'ArrowLeft') kb.current.pan(step, 0);
      else if (e.key === 'ArrowRight') kb.current.pan(-step, 0);
      else if (e.key === 'ArrowUp') kb.current.pan(0, step);
      else if (e.key === 'ArrowDown') kb.current.pan(0, -step);
      else if (e.key === '+' || e.key === '=') kb.current.zoomBy(1.2);
      else if (e.key === '-' || e.key === '_') kb.current.zoomBy(1 / 1.2);
      else if (e.key === '0') kb.current.fit();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const zoomBy = (f: number) => { setAnimate(true); setCam((c) => ({ ...c, k: Math.max(0.35, Math.min(2.2, c.k * f)), x: c.x * f, y: c.y * f })); };

  kb.current = { fit, zoomBy, pan: (dx, dy) => { setAnimate(true); setCam((c) => ({ ...c, x: c.x + dx, y: c.y + dy })); } };
  const worldTf = `translate(${size.w / 2 + cam.x}px, ${size.h / 2 + cam.y}px) scale(${cam.k})`;
  // com o mapa afastado os nomes não encolhem com ele, para se lerem sempre
  const lk = Math.min(1.5, Math.max(1, 1 / cam.k));
  const running = (id: string) => (live[id]?.runningThreads.length || 0) > 0;
  const linkGroups = new Map<string, typeof links>();
  for (const l of links) {
    const key = nodes.get(l.to)?.teamId ?? nodes.get(l.from)?.teamId ?? 'loose';
    linkGroups.set(key, [...(linkGroups.get(key) ?? []), l]);
  }
  const linkRelevant = (l: (typeof links)[number]) => l.kind === 'team' || running(l.from) || running(l.to) || (!!focus && (l.from === focus.id || l.to === focus.id));
  // o que um agente te quer mostrar e ainda não viste (só do último dia; o ecrã que tu abres não conta)
  const latestUnseen = (a: Agent) => artifacts.filter((x) => x.agentId === a.id && x.kind !== 'screen' && !ui.seen[x.id] && Date.now() - x.createdAt < 86_400_000).sort((x, y) => y.createdAt - x.createdAt)[0];

  return (
    <div
      ref={ref}
      className={`map ${focus ? 'is-focus' : ''} ${tight ? 'tight' : ''}`}
      inert={ui.view !== 'map' && !focus}
      onPointerDown={(e) => onDown(e)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onDoubleClick={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('map-grid') || (e.target as HTMLElement).classList.contains('sky')) fit(); }}
      onWheel={onWheel}
    >
      <Sky theme={theme} still={reduceMotion} />
      <div className="map-grid" style={{ backgroundPosition: `${size.w / 2 + cam.x}px ${size.h / 2 + cam.y}px`, backgroundSize: `${72 * cam.k}px ${72 * cam.k}px, ${72 * cam.k}px ${72 * cam.k}px` }} />
      <div className="world" style={{ ['--lk' as string]: lk, transform: worldTf, transition: animate ? 'transform .85s cubic-bezier(.2,.8,.2,1)' : 'none' }}>
        <svg className="links" width="1" height="1">
          <defs>
            {links.map((l) => {
              const a = pos(l.from), b = pos(l.to);
              const ca = agents.find((x) => x.id === l.from)?.color || '#888', cb = agents.find((x) => x.id === l.to)?.color || '#888';
              return (
                <linearGradient key={l.from + l.to} id={`g-${l.from}-${l.to}`} gradientUnits="userSpaceOnUse" x1={a.x} y1={a.y} x2={b.x} y2={b.y}>
                  <stop offset="0" stopColor={ca} stopOpacity=".7" /><stop offset="1" stopColor={cb} stopOpacity=".7" />
                </linearGradient>
              );
            })}
          </defs>
          {[...linkGroups].map(([team, group]) => (
            <g key={team} className="link-group" data-team={team}>
              {group.map((l) => {
                const hot = running(l.to) || running(l.from);
                const rel = linkRelevant(l);
                return (
                  <g key={l.from + l.to} opacity={focus ? 0 : rel ? 0.9 : 0.3} style={{ transition: 'opacity .5s' }}>
                    <path d={between(pos(l.from), pos(l.to), lk)} fill="none" stroke={`url(#g-${l.from}-${l.to})`} className={`beads ${hot ? 'hot' : ''}`} />
                    {hot && !reduceMotion && [0, 1, 2].map((n) => (
                      <circle key={n} className="bead-spark" r={n ? 1.7 : 2.4} fill={agents.find((x) => x.id === (running(l.to) ? l.to : l.from))?.color}>
                        <animateMotion dur="2.6s" begin={`${n * 0.8}s`} repeatCount="indefinite" path={between(pos(l.from), pos(l.to), lk)} keyPoints={running(l.to) ? '1;0' : '0;1'} keyTimes="0;1" calcMode="linear" />
                        <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.15;.8;1" dur="2.6s" begin={`${n * 0.8}s`} repeatCount="indefinite" />
                      </circle>
                    ))}
                  </g>
                );
              })}
            </g>
          ))}
          {channels.map((c) => chPos[c.id] && c.memberIds.map((m) => (
            <path key={c.id + m} d={between(chPos[c.id], pos(m), lk, 36)} fill="none" stroke={agents.find((a) => a.id === m)?.color || '#888'} strokeOpacity={focus ? 0 : 0.34} className="beads fine" />
          )))}
        </svg>

        {channels.map((c) => {
          const p = chPos[c.id];
          if (!p) return null;
          const cols = c.memberIds.map((m) => agents.find((a) => a.id === m)?.color).filter(Boolean) as string[];
          const step = 360 / Math.max(1, cols.length);
          const busy = c.memberIds.some((m) => running(m));
          return (
            <button key={c.id} className={`chan ${busy ? 'busy' : ''} ${ui.channel === c.id ? 'on' : ''}`} style={{ left: p.x, top: p.y, opacity: focus ? 0 : 1, pointerEvents: focus ? 'none' : undefined }}
              onPointerDown={(e) => e.stopPropagation()} onClick={() => openChannel(c.id)} aria-label={`Canal ${c.name}`}>
              <span className="chan-ring" style={{ background: `conic-gradient(${cols.map((col, i) => `${col} ${i * step}deg ${(i + 1) * step - 6}deg, transparent ${(i + 1) * step - 6}deg ${(i + 1) * step}deg`).join(',')})` }} />
              <span className="chan-core">#</span>
              <span className="chan-name">{c.name}</span>
            </button>
          );
        })}

        {spots.map((s, si) => {
          const t = teams.find((x) => x.id === s.id)!;
          const count = agents.filter((a) => a.teamId === t.id).length;
          const chief = agents.find((a) => a.id === t.chiefId);
          const dim = (focus && focus.teamId !== t.id) || (!!ui.team && ui.team !== t.id);
          const cl = live[t.chiefId || '']?.state || 'idle';
          const at = pos(s.chiefId); // segue o Chief, também enquanto o arrastas
          return (
            <div key={s.id} inert={!!focus} className="team-label" data-tour={si === 0 ? 'team' : undefined} style={{ left: at.x, top: at.y + (cl === 'idle' && !live[t.chiefId || '']?.label ? 58 + 19 * lk : 58 + 36 * lk), transform: `translateX(-50%) scale(${lk})`, transformOrigin: 'top center', opacity: focus ? 0 : dim ? 0.15 : 1, pointerEvents: focus ? 'none' : undefined }}>
              <button className={`team-open ${ui.team === t.id ? 'on' : ''}`} title={`Open ${t.name}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => openTeam(t.id)}><b style={{ color: t.color }}>{t.name}</b><span>{count}{chief ? '' : ' · no chief'}</span></button>
              <button className="team-add" title={`New agent in ${t.name}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => setUi({ newAgent: { teamId: t.id } })}><Icon name="plus" size={11} stroke={2} /></button>
            </div>
          );
        })}

        {agents.map((a) => {
          const p = pos(a.id);
          const tourMark = a.central ? 'central' : a.id === agents.find((x) => !x.central && !teams.some((t) => t.chiefId === x.id))?.id ? 'agent' : undefined;
          const n = nodes.get(a.id);
          const l = live[a.id];
          const onCall = call?.agentId === a.id;
          const st: FaceState = ui.settings && focus?.id === a.id ? 'idle' : onCall ? (call!.state === 'speaking' ? 'talk' : call!.state === 'thinking' ? 'work' : call!.state === 'muted' ? 'sleep' : l?.state || 'idle') : l?.state || 'idle';
          const isFocus = focus?.id === a.id;
          const dim = focus && !isFocus;
          const aside = !!ui.team && a.teamId !== ui.team;
          const size = isFocus && !portrait && !fl.compact ? (tight ? 128 : 188) : a.central ? 140 : 124;
          const art = latestUnseen(a);
          return (
            <div key={a.id} className={`node ${isFocus ? 'focused' : ''} ${n?.chief ? 'chief' : ''}`} style={{ left: p.x, top: p.y, opacity: dim ? 0 : aside ? 0.22 : 1, pointerEvents: dim ? 'none' : undefined, zIndex: isFocus ? 5 : 2 }}>
              <div className={st === 'work' ? 'node-glow working-glow' : 'node-glow'} style={{ background: glow(a.color, st === 'work' || st === 'talk' ? 0.24 : 0.13) }} />
              <div className="node-hit" data-tour={tourMark} style={{ width: size, height: size }} onPointerDown={(e) => onDown(e, a.id)} role="button" tabIndex={0} aria-label={`Open ${a.name}`} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); openAgent(a.id); } }}>
                <Face id={a.id} shape={a.shape} state={st} color={a.color} size={size} chief={!!n?.chief} />
              </div>
              {!isFocus && (
                <div className="node-label" style={{ transform: `translateX(-50%) scale(${lk})` }}>
                  <b style={{ color: a.central ? 'var(--c-text)' : a.color }}>{a.name}</b>
                  {(l?.label || st !== 'idle' || (a.central && agents.length === 1)) && <span style={{ color: STATE_COLOR[st] || 'var(--c-text-3)' }}>{l?.label || (st === 'idle' ? 'say hi' : STATE_TEXT[st])}</span>}
                </div>
              )}
              {!!l?.pending && <span className="node-badge" title="Needs you">{l.pending}</span>}
              {(onCall ? call!.line : l?.bubble) && (st === 'work' || st === 'talk') && !isFocus && (
                <div className={`node-caption ${st}`} key={onCall ? call!.line : l?.bubble} style={{ ['--c' as string]: a.color }}>
                  <i className="cap-wave" aria-hidden="true"><b /><b /><b /></i><span>{onCall ? call!.line : l?.bubble}</span>
                </div>
              )}
              {art && !isFocus && (
                <button className="node-art" title={`${a.name} wants to show you ${art.title}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => showArtifact(art.id)}>
                  <Icon name="eye" size={13} /><span>{art.title}</span>
                </button>
              )}
            </div>
          );
        })}

      </div>
      {!focus && flows.length > 0 && <FlowsCanvas flows={flows} cam={cam} size={size} pos={(id) => (nodes.has(id) || drag[id] || chPos[id] ? pos(id) : null)} />}
      {focus && !portrait && arrived && !livePanel && (
        <Revolver
          hub={!!ui.settings}
          ringless
          agent={focus}
          at={{ x: size.w / 2 + cam.x + pos(focus.id).x * cam.k, y: size.h / 2 + cam.y + pos(focus.id).y * cam.k }}
          R={fl.R}
          labels={fl.labels}
          compact={fl.compact}
        />
      )}

      {focus && arrived && !livePanel && (ui.settings
        ? <SettingsHub at={{ x: size.w / 2 + cam.x + pos(focus.id).x * cam.k, y: size.h / 2 + cam.y + pos(focus.id).y * cam.k }} w={mapW} h={size.h} />
        : <AgentHub agent={focus} at={{ x: size.w / 2 + cam.x + pos(focus.id).x * cam.k, y: size.h / 2 + cam.y + pos(focus.id).y * cam.k }} w={mapW} h={size.h} />)}
      {focus && <button className="back-link map-back" onPointerDown={(e) => e.stopPropagation()} onClick={closeFocus}><Icon name="back" size={14} /><span className="lbl">Team map</span> <kbd>esc</kbd></button>}
      <div className={`map-ctl ${focus ? "hide" : ""}`} onPointerDown={(e) => e.stopPropagation()}>
        <button onClick={() => setLegend((v) => !v)} className={legend ? 'on' : ''}><Icon name="info" size={14} /><span className="lbl">Legend</span></button>
        <i />
        <button onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out"><Icon name="zoomOut" size={14} /></button>
        <button onClick={() => zoomBy(1.2)} aria-label="Zoom in"><Icon name="zoomIn" size={14} /></button>
        <button onClick={fit} title="Fit everything"><Icon name="fit" size={14} /><span className="lbl">Fit</span></button>
        {legend && (
          <div className="legend">
            {(['work', 'ask', 'happy', 'stalled', 'idle'] as FaceState[]).map((s) => (
              <div key={s}><i style={{ background: STATE_COLOR[s] || '#726c61', boxShadow: `0 0 8px ${STATE_COLOR[s] || 'transparent'}` }} />{STATE_TEXT[s]}</div>
            ))}
            <div><Icon name="crown" size={12} />Team chief</div>
            <div><span className="legend-dot" />streaks of light: work passing between agents</div>
          </div>
        )}
      </div>
    </div>
  );
}
