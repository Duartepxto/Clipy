// O revólver: os sistemas do agente giram à volta dele como as câmaras de um
// tambor. Cada câmara tem ícone e texto (nome + estado), como no Orbit. O que
// fica à direita é o que está aberto; a ranhura vazia quer dizer "nada aberto".
// Gira-se com a roda do rato, arrastando, com as setas ou clicando numa câmara.
// Linhas retas de cada câmara ao agente; quando um sistema é usado, um risco de
// luz corre pela linha até ele.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Agent, FaceState } from '../../../shared/types.ts';
import { Icon } from '../ui/Icon.tsx';
import { Hub } from '../map/SettingsHub.tsx';
import { api, closeFocus, LIVE_PANELS, openSettings, setUi, useStore } from '../store.ts';
import { agentSystems, settingsSystems, type AgentSystem, type Facts } from './systems.ts';

const STATE_TEXT: Record<FaceState, string> = {
  idle: 'free', work: 'working', talk: 'replying', ask: 'needs you', sleep: 'asleep', happy: 'done', stalled: 'stopped',
};
const STATE_COLOR: Partial<Record<FaceState, string>> = { work: '#7cf0c8', talk: '#7cf0c8', ask: '#ffb04d', stalled: '#ff5d6c', happy: '#c6e86b' };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Tamanho do revólver e onde fica o agente. Sem painel aberto o agente fica no
 * meio; com um painel aberto o revólver passa para a esquerda e o painel abre
 * ao lado (com espaço para os textos das câmaras se a janela for larga).
 */
export function focusLayout(mapW: number, h: number, panelOpen: boolean) {
  const full = clamp((h - 150) / 2.15, 140, 215);
  if (!panelOpen) return { R: full, x: mapW / 2, panelLeft: 0, wide: true, labels: mapW >= 640, compact: false };
  // com um painel aberto o revólver encolhe e fica junto ao canto, para o painel ter o espaço
  if (mapW >= 760) { const R = clamp((h - 260) / 2.4, 92, 112); const x = R + 50; return { R, x, panelLeft: x + R + 46, wide: true, labels: false, compact: true }; }
  return { R: full, x: mapW / 2, panelLeft: 0, wide: false, labels: false, compact: false };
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
      api<{ missingTokens?: boolean; days: { turns: number; tokens: number; costUsd: number }[] }>('GET', `/api/agents/${agent.id}/usage`).catch(() => null),
    ]).then(([sk, mem, us]) => {
      if (off) return;
      const w = us?.days.reduce((a, d) => ({ t: a.t + d.turns, k: a.k + d.tokens, c: a.c + d.costUsd }), { t: 0, k: 0, c: 0 });
      setF({ skills: sk?.length, memoryLines: mem ? mem.text.split('\n').filter((l) => l.trim()).length : undefined, weekTurns: w?.t, weekTokens: us?.missingTokens ? undefined : w?.k, weekCost: w?.c });
    });
    return () => { off = true; };
  }, [agent.id, agent.engine, turns]);
  return f;
}

type Side = 'r' | 'l' | 't' | 'b';
/** De que lado do círculo fica o texto de uma câmara, conforme o ângulo em que está. */
function sideOf(deg: number): Side {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  if (Math.abs(s) > 0.92) return s < 0 ? 't' : 'b';
  return c >= 0 ? 'r' : 'l';
}

export function Revolver({ agent, at, R, labels, compact = false, hub = false, ringless = false }: { agent: Agent; at: { x: number; y: number }; R: number; labels: boolean; compact?: boolean; hub?: boolean; ringless?: boolean }) {
  const state = useStore((s) => s);
  const facts = useFacts(agent);
  const panel = useStore((s) => (s.ui.settings ? s.ui.settingsTab : s.ui.panel));
  const live = state.live[agent.id];
  const team = state.teams.find((t) => t.id === agent.teamId);
  const st = live?.state || 'idle';

  // no centro de definições, as câmaras são as definições e não há ranhura vazia
  const items = useMemo(() => (hub ? settingsSystems(state) : agentSystems(agent, state, facts)), [agent, state, facts, hub]);
  const slots: (AgentSystem | null)[] = useMemo(() => (hub ? items : [null, ...items]), [items, hub]);
  const n = slots.length, step = 360 / n;
  const sel = Math.max(0, slots.findIndex((s) => s && s.key === panel));

  // rotação acumulada: gira sempre pelo caminho mais curto
  const [rot, setRot] = useState(-sel * step);
  const [dragging, setDragging] = useState(false);
  const [settled, setSettled] = useState(false);
  const [spinS, setSpin] = useState(0.9);
  const rotRef = useRef(rot);
  rotRef.current = rot;
  useEffect(() => {
    if (dragging) return;
    const target = -sel * step;
    const k = Math.round((rotRef.current - target) / 360);
    let next = target + 360 * k;
    const d = next - rotRef.current;
    // saltos grandes: uma volta extra no sentido do movimento, para se ver a girar
    const steps = Math.round(Math.abs(d) / step);
    if (steps >= 2) next += Math.sign(d) * 360;
    setSpin(steps === 0 ? 0.5 : Math.min(1.9, 0.75 + steps * 0.2 + (steps >= 2 ? 0.35 : 0)));
    setRot(next);
    setSettled(false);
    const t = setTimeout(() => setSettled(true), 900 + steps * 150);
    return () => clearTimeout(t);
  }, [sel, step, dragging]);

  const open = (i: number) => {
    const s = slots[((i % n) + n) % n];
    if (hub) { if (s) setUi({ settingsTab: s.key }); return; }
    if (s?.key === 'settings') { openSettings(); return; }
    setUi((u) => ({ panel: s ? (s.key as typeof u.panel) : null, stage: null, chatOpen: u.chatOpen || !!s }));
  };
  // rodar com a roda/setas salta a ranhura vazia: só se fecha um sistema clicando na ranhura, no X ou com Esc
  const spin = (d: number) => {
    let i = (((sel + d) % n) + n) % n;
    if (i === 0 && !hub) i = (((i + d) % n) + n) % n;
    open(i);
  };

  // roda do rato, setas
  const lastWheel = useRef(0);
  const onWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const t = Date.now();
    if (t - lastWheel.current < 260 || Math.abs(e.deltaY + e.deltaX) < 4) return;
    lastWheel.current = t;
    spin(e.deltaY + e.deltaX > 0 ? 1 : -1);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (ringless) return;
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
    else if (d.click !== null) open(d.click === sel && !hub ? 0 : d.click);
  };

  const showText = labels && settled && !dragging;

  return (
    <div ref={root} className={`rev ${dragging ? 'dragging' : ''} ${compact ? 'compact' : ''} ${ringless ? 'ringless' : ''}`} data-tour="ring" style={{ left: at.x, top: at.y, ["--spin" as string]: `${spinS}s` }} onWheel={ringless ? undefined : onWheel}>
      {!ringless && <>
      <svg className="rev-track" width={2 * R + 150} height={2 * R + 150} viewBox={`${-R - 75} ${-R - 75} ${2 * R + 150} ${2 * R + 150}`}>
        <g className="rev-dashring"><circle r={R} fill="none" stroke="var(--c-line-strong)" strokeOpacity=".6" strokeWidth="1" strokeDasharray="2 9" /></g>
        <circle r={R} fill="none" stroke="transparent" strokeWidth="100" pointerEvents="stroke" style={{ cursor: dragging ? 'grabbing' : 'grab' }}
          onPointerDown={(e) => startDrag(e, null)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} />
        {/* marca da posição "aberto", à direita */}
        <path d={`M${R + 34} -7 L${R + 42} 0 L${R + 34} 7`} fill="none" stroke="var(--c-text-3)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>

      <div className="rev-in">
        <div className="rev-wheel" style={{ transform: `rotate(${rot}deg)` }}>
          {slots.map((s, i) => {
            const a = i * step;
            const hot = !!s && live?.system === s.key;
            const on = i === sel;
            const side = sideOf(a + rot);
            // dois rótulos lado a lado em cima/em baixo: o da esquerda cresce para a esquerda e o da direita para a direita
            const cx = Math.cos(((a + rot) * Math.PI) / 180);
            const lean = side === 't' || side === 'b' ? (cx < -0.05 ? 'lean-l' : cx > 0.05 ? 'lean-r' : '') : '';
            return (
              <div key={s ? s.key : 'empty'} className="rev-slot" style={{ transform: `rotate(${a}deg)`, ['--c' as string]: agent.color }}>
                <i className={`rev-spoke ${hot ? 'hot' : ''} ${on ? 'on' : ''}`} style={{ width: R - 28 }}>{hot && <b />}</i>
                <button
                  className={`rev-chip ${on ? 'on' : ''} ${hot ? 'hot' : ''} ${s?.tone || ''} ${s ? '' : 'empty'} ${s?.global ? 'global' : ''}`}
                  style={{ left: R, transform: `translate(-50%, -50%) rotate(${-(a + rot)}deg) scale(${on ? 1.18 : 1})`, animationDelay: `${120 + i * 55}ms` }}
                  aria-label={s ? `${s.label}: ${s.value} · ${s.status}` : 'Nothing open'}
                  onPointerDown={(e) => startDrag(e, i)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}
                >
                  {s ? <Icon name={s.icon} size={20} stroke={1.7} /> : <span className="rev-gap" />}
                  {s?.tone === 'warn' && <em className="rev-badge" />}
                  <span className={`rev-label side-${side} ${lean} ${showText ? 'show' : ''}`}>
                    <b>{s ? s.label : 'Nothing open'}</b>
                    <i>{s ? s.value : 'spin to open a system'}</i>
                    {s && <u>{s.status}</u>}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
      </>}

      {live?.system && <div className="receive" style={{ ['--c' as string]: agent.color }}><i /><i /></div>}

      <div className="rev-name">
        <h2>{agent.name}</h2>
        <div className="rev-role" style={{ color: agent.color }}>{hub ? 'Settings' : agent.central ? 'Central agent' : `${team && team.chiefId === agent.id ? 'Chief · ' : ''}${team?.name || agent.role}`}</div>
        {!hub && <div className="rev-state" style={{ color: STATE_COLOR[st] || 'var(--c-text-3)' }}><i style={{ background: STATE_COLOR[st] || 'var(--c-text-3)' }} />{live?.label || STATE_TEXT[st]}</div>}
      </div>
    </div>
  );
}

/** Quando a janela é estreita e o painel cobre o mapa, os sistemas ficam numa linha de símbolos por cima dele. */
export function SystemStrip({ agent }: { agent: Agent }) {
  const state = useStore((s) => s);
  const facts = useFacts(agent);
  const panel = useStore((s) => s.ui.panel);
  const items = useMemo(() => agentSystems(agent, state, facts), [agent, state, facts]);
  return (
    <div className="sys-strip" role="tablist" aria-label="Systems" style={{ ['--c' as string]: agent.color }}>
      {items.map((it) => (
        <button key={it.key} role="tab" aria-selected={it.key === panel} className={`ss ${it.key === panel ? 'on' : ''} ${it.tone || ''}`} title={`${it.label}: ${it.value}`} aria-label={`${it.label}: ${it.value}`}
          onClick={() => (it.key === 'settings' ? openSettings() : setUi({ panel: it.key as never, stage: null }))}>
          <Icon name={it.icon} size={17} />
          {it.tone === 'warn' && <em />}
        </button>
      ))}
    </div>
  );
}

/** Os sistemas do agente como abas com texto, por cima da coluna: Chat primeiro, depois cada sistema. */
export function AgentTabs({ agent }: { agent: Agent }) {
  const state = useStore((s) => s);
  const facts = useFacts(agent);
  const panel = useStore((s) => s.ui.panel);
  const items = useMemo(() => agentSystems(agent, state, facts).filter((it) => it.key !== 'settings'), [agent, state, facts]);
  const onChat = !panel || LIVE_PANELS.has(panel as string);
  return (
    <nav className="agent-tabs" role="tablist" aria-label={`${agent.name}`} style={{ ['--c' as string]: agent.color }}>
      <button role="tab" aria-selected={onChat} className={onChat ? 'on' : ''} onClick={() => setUi({ panel: null, stage: null, chatOpen: true })}>Chat</button>
      {items.map((it) => (
        <button key={it.key} role="tab" aria-selected={it.key === panel} className={`${it.key === panel ? 'on' : ''} ${it.tone || ''}`} title={`${it.label}: ${it.value}`}
          onClick={() => setUi({ panel: it.key as never, stage: null, chatOpen: true })}>
          {it.label}{it.tone === 'warn' && <em aria-label="needs attention" />}
        </button>
      ))}
    </nav>
  );
}

/** As definições, na coluna: o título e uma fila de separadores (a mesma ideia das abas do agente). */
export function SettingsTabs() {
  const state = useStore((s) => s);
  const tab = useStore((s) => s.ui.settingsTab);
  const items = useMemo(() => settingsSystems(state), [state]);
  return (
    <div className="set-top">
      <div className="set-ttl">
        <h2>Settings</h2>
        <button className="icon-btn" onClick={closeFocus} aria-label="Close settings" title="Close (Esc)"><Icon name="x" size={15} /></button>
      </div>
      <nav className="set-tabs" role="tablist" aria-label="Settings">
        {items.map((it) => (
          <button key={it.key} role="tab" aria-selected={it.key === tab} className={`${it.key === tab ? 'on' : ''} ${it.tone || ''}`} title={`${it.label}: ${it.value}`} onClick={() => setUi({ settingsTab: it.key })}>
            <Icon name={it.icon} size={14} />{it.label}{it.tone === 'warn' && <em aria-label="needs attention" />}
          </button>
        ))}
      </nav>
    </div>
  );
}

/** Os sistemas do agente à volta dele no mapa (Chat primeiro); a página abre na coluna. */
export function AgentHub({ agent, at, w, h }: { agent: Agent; at: { x: number; y: number }; w: number; h: number }) {
  const state = useStore((s) => s);
  const facts = useFacts(agent);
  const panel = useStore((s) => s.ui.panel);
  const threads = useStore((s) => s.threads);
  const items = useMemo(() => {
    const n = threads.filter((t) => t.agentId === agent.id && !t.archived).length;
    const chat = { key: 'chat', icon: 'chat' as const, label: 'Chat', value: n ? `${n} ${n === 1 ? 'conversation' : 'conversations'}` : 'Say hello', status: 'talk and give work' };
    return [chat, ...agentSystems(agent, state, facts).filter((it) => it.key !== 'settings')];
  }, [agent, state, facts, threads]);
  const onChat = !panel || LIVE_PANELS.has(panel as string);
  // a secção que o agente está a usar agora manda luz de volta para ele
  const sys = state.live[agent.id]?.system as string | null | undefined;
  const hot = sys ? (LIVE_PANELS.has(sys) ? 'computer' : sys) : null;
  return <Hub items={items} sel={onChat ? 'chat' : (panel as string)} at={at} w={w} h={h} label={agent.name} color={agent.color} hot={hot}
    onPick={(k) => setUi({ panel: k === 'chat' ? null : (k as never), stage: null, chatOpen: true, colHidden: false })} />;
}
