// Os sistemas de um agente em foco, em dois arcos à volta dele, cada um
// ligado por uma linha reta. Quando um sistema está a ser usado, os dados
// viajam pela linha para dentro do agente, que pulsa ao recebê-los.
import { useEffect, useState } from 'react';
import type { Agent, FaceState } from '../../../shared/types.ts';
import { Icon } from '../ui/Icon.tsx';
import { api, setUi, useStore } from '../store.ts';
import { agentSystems, type Facts } from './systems.ts';

const STATE_TEXT: Record<FaceState, string> = {
  idle: 'livre', work: 'a trabalhar', talk: 'a responder', ask: 'precisa de ti', sleep: 'a dormir', happy: 'terminou', stalled: 'parado',
};
const STATE_COLOR: Partial<Record<FaceState, string>> = { work: '#7cf0c8', talk: '#7cf0c8', ask: '#ffb04d', stalled: '#ff5d6c', happy: '#c6e86b' };

const PILL_H = 46, GAP = 8;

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
      setF({
        skills: sk?.length, memoryLines: mem ? mem.text.split('\n').filter((l) => l.trim()).length : undefined,
        weekTurns: w?.t, weekTokens: w?.k, weekCost: w?.c,
      });
    });
    return () => { off = true; };
  }, [agent.id, agent.engine, turns]);
  return f;
}

export function SystemsRing({ agent, at, room, height }: { agent: Agent; at: { x: number; y: number }; room: number; height: number }) {
  // cabe no espaço do mapa: cartões mais estreitos e arcos mais apertados se for preciso
  const compact = room < 820;
  const PILL_W = compact ? 138 : 172;
  const inner = compact ? 92 : 128;
  const bulge = compact ? 22 : 46;
  const rowH = Math.min(PILL_H + GAP, (height - 150) / 7);
  const state = useStore((s) => s);
  const facts = useFacts(agent);
  const open = useStore((s) => s.ui.panel);
  const live = state.live[agent.id];
  const systems = agentSystems(agent, state, facts);
  const team = state.teams.find((t) => t.id === agent.teamId);
  const st = live?.state || 'idle';

  // dois arcos como parênteses: o meio fica mais longe do agente
  const place = (side: 'left' | 'right', i: number, n: number) => {
    const t = n === 1 ? 0 : (i - (n - 1) / 2) / ((n - 1) / 2);
    const y = t * ((n - 1) / 2) * rowH;
    const dx = inner + bulge * (1 - t * t);
    return side === 'left' ? { x: -dx, y } : { x: dx, y };
  };
  const left = systems.filter((s) => s.side === 'left');
  const right = systems.filter((s) => s.side === 'right');
  const placed = [...left.map((s, i) => ({ s, p: place('left', i, left.length) })), ...right.map((s, i) => ({ s, p: place('right', i, right.length) }))];

  return (
    <div className={`ring ${compact ? 'compact' : ''}`} data-tour="ring" style={{ left: at.x, top: at.y }} onPointerDown={(e) => e.stopPropagation()}>
      <svg className="ring-lines" width="1" height="1">
        {placed.map(({ s, p }) => {
          const hot = live?.system === s.key;
          const sel = open === s.key;
          const d = `M${p.x} ${p.y} L0 0`;
          return (
            <g key={s.key}>
              <path d={d} stroke={hot || sel ? agent.color : '#3a372f'} strokeOpacity={hot ? 0.9 : sel ? 0.7 : 0.55} strokeWidth={hot ? 1.6 : 1} strokeDasharray={hot || sel ? undefined : '2 4'} />
              {hot && [0, 0.33, 0.66].map((b) => (
                <circle key={b} r="2.6" fill={agent.color} className="packet">
                  <animateMotion dur="1s" begin={`${b}s`} repeatCount="indefinite" path={d} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines=".5 0 .9 .6" />
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      {live?.system && <div className="receive" style={{ ['--c' as string]: agent.color }}><i /><i /></div>}

      {placed.map(({ s, p }) => {
        const hot = live?.system === s.key;
        return (
          <button
            key={s.key}
            className={`sys ${s.side} ${open === s.key ? 'on' : ''} ${hot ? 'hot' : ''} ${s.tone || ''}`}
            style={{ left: s.side === 'left' ? p.x - PILL_W : p.x, top: p.y - PILL_H / 2, width: PILL_W, ['--c' as string]: agent.color }}
            onClick={() => setUi((u) => ({ panel: u.panel === s.key ? null : s.key, stage: null, chatOpen: true }))}
          >
            <span className="sys-ic"><Icon name={s.icon} size={14} /></span>
            <span className="sys-txt">
              <span className="sys-k">{s.label}</span>
              <b>{s.value}</b>
              <span className="sys-st">{s.status}</span>
            </span>
          </button>
        );
      })}

      <div className="ring-name">
        <h2>{agent.name}</h2>
        <div className="ring-role" style={{ color: agent.color }}>{agent.central ? 'AGENTE CENTRAL' : `${team && team.chiefId === agent.id ? 'CHIEF · ' : ''}${(team?.name || agent.role).toUpperCase()}`}</div>
        <div className="ring-state" style={{ color: STATE_COLOR[st] || 'var(--c-text-3)' }}><i style={{ background: STATE_COLOR[st] || 'var(--c-text-3)' }} />{live?.label || STATE_TEXT[st]}</div>
      </div>
    </div>
  );
}
