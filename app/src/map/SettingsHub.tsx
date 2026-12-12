// As definições à volta do Clipy, no espaço do mapa: as secções em duas colunas ligadas a ele
// por um fio (o motivo da marca). Em mapas estreitos ficam numa grelha por baixo dele.
// A página escolhida abre na coluna da direita, como sempre.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { settingsSystems, type AgentSystem } from '../agent/systems.ts';
import { setUi, useStore } from '../store.ts';
import { Icon } from '../ui/Icon.tsx';


type Pt = { x: number; y: number };

export function SettingsHub({ at, w, h }: { at: Pt; w: number; h: number }) {
  const state = useStore((s) => s);
  const tab = useStore((s) => s.ui.settingsTab);
  const items = useMemo(() => settingsSystems(state), [state]);
  return <Hub items={items} sel={tab} onPick={(k) => setUi({ settingsTab: k, colHidden: false })} at={at} w={w} h={h} label="Settings" />;
}

/**
 * Secções à volta de um ponto do mapa: uma órbita fina com um círculo por secção e o nome do
 * lado de fora (a ideia do antigo anel, sem rodar nem sobrepor). Sem espaço para a órbita,
 * ficam numa grelha por baixo.
 */
export function Hub({ items, sel, onPick, at, w, h, label, color }: { items: Pick<AgentSystem, 'key' | 'icon' | 'label' | 'value' | 'status' | 'tone'>[]; sel: string | null; onPick: (key: string) => void; at: Pt; w: number; h: number; label: string; color?: string }) {
  // órbita larga (nome e estado ao lado de cada círculo) ou compacta (só o nome, por baixo)
  const roomWide = Math.min(at.x - 150, w - at.x - 150, at.y - 64, h - at.y - 64);
  const wideOrbit = roomWide >= 128;
  const R = wideOrbit ? Math.min(h > 900 ? 270 : 230, roomWide) : Math.max(0, Math.min(170, at.x - 48, w - at.x - 48, at.y - 44, h - at.y - 56));
  const orbit = R >= 84;
  const compact = orbit && !wideOrbit;
  const n = items.length;
  const pos = items.map((it, i) => {
    if (orbit) {
      // arco de 300°, com a abertura por baixo (onde está o nome do agente); a 1.ª secção no topo
      const gap = compact ? (Math.PI * 11) / 18 : Math.PI / 3, step = (2 * Math.PI - gap) / Math.max(1, n - 1);
      const slots = Array.from({ length: n }, (_, k) => Math.PI / 2 + gap / 2 + k * step);
      const top = slots.reduce((b, x, k) => (Math.abs(x - 1.5 * Math.PI) < Math.abs(slots[b] - 1.5 * Math.PI) ? k : b), 0);
      const a = slots[(top + i) % n];
      const c = Math.cos(a), sn = Math.sin(a);
      const side = compact ? 'b' : c > 0.3 ? 'r' : c < -0.3 ? 'l' : sn < 0 ? 't' : 'b';
      return { it, x: at.x + R * c, y: at.y + R * sn, side };
    }
    const bw = Math.min(200, (w - 40) / 2);
    const col = i % 2, row = Math.floor(i / 2);
    return { it, x: at.x + (col ? 4 : -4 - bw), y: at.y + 138 + row * 50, side: 'g', bw };
  });
  const cur = pos.find((p) => p.it.key === sel);
  // ao mudar de secção, o traço antigo recolhe para o agente e o novo cresce do agente até ao ícone
  const last = useRef<{ key: string; x: number; y: number } | null>(null);
  const [leaving, setLeaving] = useState<{ key: string; x: number; y: number } | null>(null);
  // o círculo só acende quando o traço lá chega
  const [lit, setLit] = useState<string | null>(sel);
  useEffect(() => {
    const was = last.current;
    last.current = cur ? { key: cur.it.key, x: cur.x, y: cur.y } : null;
    const changed = !!was && was.key !== cur?.it.key;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (changed) setLeaving(was);
    setLit(changed && !reduce ? null : cur?.it.key ?? null);
    const t1 = changed && !reduce ? setTimeout(() => setLit(cur?.it.key ?? null), (0.2 + 0.42) * 1000) : undefined;
    const t2 = changed ? setTimeout(() => setLeaving(null), 420) : undefined;
    return () => { clearTimeout(t1); clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.it.key]);
  return (
    <div className={`hub ${orbit ? 'orbit' : 'grid'}${compact ? ' compact' : ''}`} onPointerDown={(e) => e.stopPropagation()} style={color ? { ['--hc' as string]: color } : undefined}>
      {orbit && (
        <svg className="hub-wires" width={w} height={h} aria-hidden>
          <circle cx={at.x} cy={at.y} r={R} />
          {leaving && <Spoke key={`out-${leaving.key}`} from={at} to={leaving} out />}
          {cur && <Spoke key={`in-${cur.it.key}`} from={at} to={cur} delay={leaving ? 0.2 : 0} />}
        </svg>
      )}
      <nav aria-label={label} role="tablist">
        {pos.map(({ it, x, y, side, bw }, i) => orbit ? (
          <button key={it.key} role="tab" aria-selected={it.key === sel} className={`orb-it side-${side} ${it.key === lit ? 'on' : ''} ${it.key === sel ? 'picked' : ''} ${it.tone || ''}`}
            style={{ left: x, top: y, animationDelay: `${i * 22}ms` }} title={it.status} onClick={() => onPick(it.key)}>
            {it.key === lit && <span className="orb-sparks" aria-hidden>{[0, 1, 2, 3, 4].map((k) => <i key={k} style={{ ['--k' as string]: k }} />)}</span>}
            <span className="orb-ic"><Icon name={it.icon} size={16} /></span>
            <span className="orb-tx"><b>{it.label}</b><i>{it.value}</i></span>
            {it.tone === 'warn' && <em aria-label="needs attention" />}
          </button>
        ) : (
          <button key={it.key} role="tab" aria-selected={it.key === sel} className={`hub-it ${it.key === sel ? 'on' : ''} ${it.tone || ''}`}
            style={{ left: x, top: y, width: bw, height: 44 }} title={it.status} onClick={() => onPick(it.key)}>
            <span className="hub-ic"><Icon name={it.icon} size={15} /></span>
            <span className="hub-tx"><b>{it.label}</b></span>
            {it.tone === 'warn' && <em aria-label="needs attention" />}
          </button>
        ))}
      </nav>
    </div>
  );
}

/**
 * O traço até à secção aberta, feito de partículas como os personagens: pontos ao longo do
 * caminho e umas poucas faíscas a correr do agente para o ícone. Cresce do agente para fora;
 * com `out`, recolhe do ícone para o agente.
 */
function Spoke({ from, to, out, delay = 0 }: { from: Pt; to: Pt; out?: boolean; delay?: number }) {
  const mid = useId().replace(/:/g, '');
  const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const ux = (to.x - from.x) / d, uy = (to.y - from.y) / d;
  const end = { x: to.x - ux * 24, y: to.y - uy * 24 };
  const path = `M${from.x},${from.y} L${end.x},${end.y}`;
  return (
    <g className={`spoke ${out ? 'out' : 'in'}`} style={{ ['--delay' as string]: `${delay}s` }}>
      <defs>
        <mask id={`m${mid}`} maskUnits="userSpaceOnUse">
          <path className="spoke-mask" d={path} pathLength={1} stroke="#fff" strokeWidth={12} fill="none" />
        </mask>
      </defs>
      <g mask={`url(#m${mid})`}>
        <path className="spoke-glow" d={path} />
        <path className="spoke-dots" d={path} />
      </g>
      {!out && [0, 1, 2, 3].map((k) => (
        <circle key={k} className="spoke-spark" r={k % 2 ? 1.6 : 2.2}>
          <animateMotion dur={`${1.5 + k * 0.35}s`} begin={`${delay + 0.35 + k * 0.42}s`} repeatCount="indefinite" path={path} />
          <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.75;1" dur={`${1.5 + k * 0.35}s`} begin={`${delay + 0.35 + k * 0.42}s`} repeatCount="indefinite" />
        </circle>
      ))}
    </g>
  );
}
