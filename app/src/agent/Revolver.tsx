// O revólver: os sistemas do agente giram à volta dele, como as câmaras de um
// tambor. O que fica à direita é o que está aberto; há uma ranhura vazia para
// não ter nada aberto. Gira-se com a roda do rato, arrastando, com as setas ou
// clicando num sistema. Linhas retas de cada câmara ao agente; quando um
// sistema está a ser usado, os dados correm pela linha até ele.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Agent, FaceState } from '../../../shared/types.ts';
import { Icon } from '../ui/Icon.tsx';
import { api, setUi, useStore } from '../store.ts';
import { agentSystems, type AgentSystem, type Facts } from './systems.ts';

const STATE_TEXT: Record<FaceState, string> = {
  idle: 'livre', work: 'a trabalhar', talk: 'a responder', ask: 'precisa de ti', sleep: 'a dormir', happy: 'terminou', stalled: 'parado',
};
const STATE_COLOR: Partial<Record<FaceState, string>> = { work: '#7cf0c8', talk: '#7cf0c8', ask: '#ffb04d', stalled: '#ff5d6c', happy: '#c6e86b' };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Tamanho do revólver e onde fica o agente quando há (ou não) um painel aberto. */
export function focusLayout(mapW: number, h: number, panelOpen: boolean) {
  const full = clamp((h - 170) / 2.2, 128, 205);
  const wide = mapW >= 820;
  const R = panelOpen && wide ? Math.min(full, 170) : full;
  const x = panelOpen && wide ? Math.max(R + 64, Math.min(mapW * 0.28, 330)) : mapW / 2;
  return { R, x, panelLeft: panelOpen && wide ? x + R + 56 : 0, wide };
}

/** Factos que vivem atrás de rotas próprias (skills, memória, uso da semana). */
export function useFacts(agent: Agent): Facts {
  const [f, setF] = useState<Facts>({});
  const turns = useStore((s) => s.live[agent.id]?.runningThreads.length || 0);
  useEffect(() => {
    let off = false;
    void Promise.all([
      api<unknown[]>('GET', `/api/agents/${agent.id}/skills`).catch(() => null),
      api<{ text: string }>('GET', `/api/agents/${agent.id}/memory`).catch(() => null),
      api<{ days: { turns: number; tokens: number; costUsd: number }[] }>('GET', `/api/agents/${agent.id}/usage`).catch(() => null),
    ]).then(([sk, mem, us]) => {
      if (off) return;
      const w = us?.days.reduce((a, d) => ({ t: a.t + d.turns, k: a.k + d.tokens, c: a.c + d.costUsd }), { t: 0, k: 0, c: 0 });
      setF({ skills: sk?.length, memoryLines: mem ? mem.text.split('\n').filter((l) => l.trim()).length : undefined, weekTurns: w?.t, weekTokens: w?.k, weekCost: w?.c });
    });
    return () => { off = true; };
  }, [agent.id, agent.engine, turns]);
  return f;
}

export function Revolver({ agent, at, R }: { agent: Agent; at: { x: number; y: number }; R: number }) {
  const state = useStore((s) => s);
  const facts = useFacts(agent);
  const panel = useStore((s) => s.ui.panel);
  const live = state.live[agent.id];
  const team = state.teams.find((t) => t.id === agent.teamId);
  const st = live?.state || 'idle';

  const items = useMemo(() => agentSystems(agent, state, facts), [agent, state, facts]);
  const slots: (AgentSystem | null)[] = useMemo(() => [null, ...items], [items]);
  const n = slots.length, step = 360 / n;
  const sel = Math.max(0, slots.findIndex((s) => s && s.key === panel));

  // rotação acumulada: gira sempre pelo caminho mais curto
  const [rot, setRot] = useState(-sel * step);
  const [dragging, setDragging] = useState(false);
  const rotRef = useRef(rot);
  rotRef.current = rot;
  useEffect(() => {
    if (dragging) return;
    const target = -sel * step;
    const k = Math.round((rotRef.current - target) / 360);
    setRot(target + 360 * k);
  }, [sel, step, dragging]);

  const open = (i: number) => {
    const s = slots[((i % n) + n) % n];
    setUi((u) => ({ panel: s ? s.key : null, stage: null, chatOpen: u.chatOpen || !!s }));
  };
  const spin = (d: number) => open(sel + d);

  // roda do rato, setas
  const lastWheel = useRef(0);
  const onWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const t = Date.now();
    if (t - lastWheel.current < 220 || Math.abs(e.deltaY + e.deltaX) < 4) return;
    lastWheel.current = t;
    spin(e.deltaY + e.deltaX > 0 ? 1 : -1);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { spin(1); e.preventDefault(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { spin(-1); e.preventDefault(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // arrastar à volta do agente
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ a0: number; r0: number; moved: boolean; click: number | null } | null>(null);
  const angle = (e: { clientX: number; clientY: number }) => {
    const r = root.current!.getBoundingClientRect();
    return (Math.atan2(e.clientY - r.top, e.clientX - r.left) * 180) / Math.PI;
  };
  const startDrag = (e: React.PointerEvent, click: number | null) => {
    e.stopPropagation();
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* sem ponteiro ativo (toque/teste) */ }
    drag.current = { a0: angle(e), r0: rotRef.current, moved: false, click };
  };
  const moveDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    let delta = angle(e) - d.a0;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    if (!d.moved && Math.abs(delta) < 4) return;
    d.moved = true;
    setDragging(true);
    setRot(d.r0 + delta);
  };
  const endDrag = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    setDragging(false);
    if (d.moved) open(Math.round(-rotRef.current / step));
    else if (d.click !== null) open(d.click === sel ? 0 : d.click);
  };

  const tip = (s: AgentSystem | null) => (s ? `${s.label}: ${s.value} · ${s.status}` : 'Nada aberto');

  return (
    <div ref={root} className={`rev ${dragging ? 'dragging' : ''}`} data-tour="ring" style={{ left: at.x, top: at.y }} onWheel={onWheel}>
      <svg className="rev-track" width={2 * R + 130} height={2 * R + 130} viewBox={`${-R - 65} ${-R - 65} ${2 * R + 130} ${2 * R + 130}`}>
        <circle r={R} fill="none" stroke="var(--c-line-strong)" strokeOpacity=".55" strokeWidth="1" strokeDasharray="1 7" />
        <circle r={R} fill="none" stroke="transparent" strokeWidth="96" pointerEvents="stroke" style={{ cursor: dragging ? 'grabbing' : 'grab' }}
          onPointerDown={(e) => startDrag(e, null)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} />
        {/* marca da posição "aberto", à direita */}
        <path d={`M${R + 31} -8 L${R + 40} 0 L${R + 31} 8`} fill="none" stroke="var(--c-text-3)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>

      <div className="rev-wheel" style={{ transform: `rotate(${rot}deg)` }}>
        {slots.map((s, i) => {
          const a = i * step;
          const hot = !!s && live?.system === s.key;
          const on = i === sel;
          return (
            <div key={s ? s.key : 'empty'} className="rev-slot" style={{ transform: `rotate(${a}deg)`, ['--c' as string]: agent.color }}>
              <i className={`rev-spoke ${hot ? 'hot' : ''} ${on ? 'on' : ''}`} style={{ width: R - 26 }}>
                {hot && [0, 1, 2].map((d) => <b key={d} style={{ animationDelay: `${d * 0.33}s` }} />)}
              </i>
              <button
                className={`rev-chip ${on ? 'on' : ''} ${hot ? 'hot' : ''} ${s?.tone || ''} ${s ? '' : 'empty'} ${s?.global ? 'global' : ''}`}
                style={{ left: R, transform: `translate(-50%, -50%) rotate(${-(a + rot)}deg) scale(${on ? 1.28 : 1})` }}
                aria-label={tip(s)}
                onPointerDown={(e) => startDrag(e, i)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}
              >
                {s ? <Icon name={s.icon} size={on ? 19 : 17} stroke={1.7} /> : <span className="rev-gap" />}
                {s?.tone === 'warn' && <em className="rev-badge" />}
                <span className="rev-tip">{s ? <><b>{s.label}</b>{s.value}<i>{s.status}</i></> : <><b>Nada aberto</b>gira para abrir um sistema</>}</span>
              </button>
            </div>
          );
        })}
      </div>

      {live?.system && <div className="receive" style={{ ['--c' as string]: agent.color }}><i /><i /></div>}

      <div className="rev-name">
        <h2>{agent.name}</h2>
        <div className="rev-role" style={{ color: agent.color }}>{agent.central ? 'AGENTE CENTRAL' : `${team && team.chiefId === agent.id ? 'CHIEF · ' : ''}${(team?.name || agent.role).toUpperCase()}`}</div>
        <div className="rev-state" style={{ color: STATE_COLOR[st] || 'var(--c-text-3)' }}><i style={{ background: STATE_COLOR[st] || 'var(--c-text-3)' }} />{live?.label || STATE_TEXT[st]}</div>
      </div>

      {/* o que está à direita: nome do sistema aberto (ou "nada aberto") */}
      {!slots[sel] && <div className="rev-now" style={{ left: R + 44 }}><span className="dim">nada aberto</span></div>}
    </div>
  );
}
