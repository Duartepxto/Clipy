// As definições à volta do Clipy, no espaço do mapa: as secções em duas colunas ligadas a ele
// por um fio (o motivo da marca). Em mapas estreitos ficam numa grelha por baixo dele.
// A página escolhida abre na coluna da direita, como sempre.
import { useMemo } from 'react';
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
  const R = wideOrbit ? Math.min(230, roomWide) : Math.max(0, Math.min(170, at.x - 48, w - at.x - 48, at.y - 44, h - at.y - 56));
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
  return (
    <div className={`hub ${orbit ? 'orbit' : 'grid'}${compact ? ' compact' : ''}`} onPointerDown={(e) => e.stopPropagation()} style={color ? { ['--hc' as string]: color } : undefined}>
      {orbit && (
        <svg className="hub-wires" width={w} height={h} aria-hidden>
          <circle cx={at.x} cy={at.y} r={R} />
          {cur && (() => {
            const d = Math.hypot(cur.x - at.x, cur.y - at.y) || 1;
            const ux = (cur.x - at.x) / d, uy = (cur.y - at.y) / d;
            return <line className="on" x1={at.x + ux * 74} y1={at.y + uy * 74} x2={cur.x - ux * 22} y2={cur.y - uy * 22} />;
          })()}
        </svg>
      )}
      <nav aria-label={label} role="tablist">
        {pos.map(({ it, x, y, side, bw }, i) => orbit ? (
          <button key={it.key} role="tab" aria-selected={it.key === sel} className={`orb-it side-${side} ${it.key === sel ? 'on' : ''} ${it.tone || ''}`}
            style={{ left: x, top: y, animationDelay: `${i * 22}ms` }} title={it.status} onClick={() => onPick(it.key)}>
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
