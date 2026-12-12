// As definições à volta do Clipy, no espaço do mapa: as secções em duas colunas ligadas a ele
// por um fio (o motivo da marca). Em mapas estreitos ficam numa grelha por baixo dele.
// A página escolhida abre na coluna da direita, como sempre.
import { useMemo } from 'react';
import { settingsSystems, type AgentSystem } from '../agent/systems.ts';
import { setUi, useStore } from '../store.ts';
import { Icon } from '../ui/Icon.tsx';

export const HUB_WIDE = 700; // a partir desta largura do mapa, colunas dos dois lados do Clipy

type Pt = { x: number; y: number };

export function SettingsHub({ at, w, h }: { at: Pt; w: number; h: number }) {
  const state = useStore((s) => s);
  const tab = useStore((s) => s.ui.settingsTab);
  const items = useMemo(() => settingsSystems(state), [state]);
  return <Hub items={items} sel={tab} onPick={(k) => setUi({ settingsTab: k })} at={at} w={w} h={h} label="Settings" />;
}

/** Secções à volta de um ponto do mapa: duas colunas com fios, ou grelha por baixo. */
export function Hub({ items, sel, onPick, at, w, h, label, color }: { items: Pick<AgentSystem, 'key' | 'icon' | 'label' | 'value' | 'status' | 'tone'>[]; sel: string | null; onPick: (key: string) => void; at: Pt; w: number; h: number; label: string; color?: string }) {
  const tab = sel;
  const wide = w >= HUB_WIDE;

  const half = Math.ceil(items.length / 2);
  const boxes = items.map((it, i) => {
    if (wide) {
      const bw = Math.min(220, (w - 2 * 140 - 48) / 2);
      const left = i < half;
      const row = left ? i : i - half;
      const rows = left ? half : items.length - half;
      const step = Math.min(70, (h - 120) / rows);
      const y = at.y - 12 + (row - (rows - 1) / 2) * step;
      const x = left ? at.x - 140 - bw : at.x + 140;
      return { it, x, y: y - 27, bw, bh: 54, ax: left ? x + bw : x, ay: y, from: { x: at.x + (left ? -46 : 46), y: at.y - 12 } };
    }
    const bw = Math.min(200, (w - 40) / 2);
    const col = i % 2, row = Math.floor(i / 2);
    const x = at.x + (col ? 4 : -4 - bw);
    const y = at.y + 138 + row * 50;
    return { it, x, y, bw, bh: 44, ax: 0, ay: 0, from: null };
  });

  return (
    <div className={`hub ${wide ? 'wide' : 'grid'}`} onPointerDown={(e) => e.stopPropagation()} style={color ? { ['--hc' as string]: color } : undefined}>
      {wide && (
        <svg className="hub-wires" width={w} height={h} aria-hidden>
          {boxes.map(({ it, ax, ay, from }) => {
            const f = from!;
            const mx = (f.x + ax) / 2;
            return <path key={it.key} className={it.key === tab ? 'on' : ''} d={`M${f.x},${f.y} C${mx},${f.y} ${mx},${ay} ${ax},${ay}`} />;
          })}
        </svg>
      )}
      <nav aria-label={label} role="tablist">
        {boxes.map(({ it, x, y, bw, bh }) => (
          <button key={it.key} role="tab" aria-selected={it.key === tab} className={`hub-it ${it.key === tab ? 'on' : ''} ${it.tone || ''}`}
            style={{ left: x, top: y, width: bw, height: bh }} title={it.status} onClick={() => onPick(it.key)}>
            <span className="hub-ic"><Icon name={it.icon} size={15} /></span>
            <span className="hub-tx"><b>{it.label}</b>{wide && <i>{it.value}</i>}</span>
            {it.tone === 'warn' && <em aria-label="needs attention" />}
          </button>
        ))}
      </nav>
    </div>
  );
}
