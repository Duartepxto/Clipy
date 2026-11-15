// Separadores em baixo (como na Revolut): Início, Mostrado, Aprovar, Definições.
import { Icon } from './ui.tsx';
import { back, open, pendingOf, useStore } from './store.ts';

const IC = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  shown: 'M4 5h16v14H4z M4 15l5-5 4 4 2-2 5 5',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M12 3v2.5 M12 18.5V21 M3 12h2.5 M18.5 12H21 M5.6 5.6l1.8 1.8 M16.6 16.6l1.8 1.8 M5.6 18.4l1.8-1.8 M16.6 7.4l1.8-1.8',
  home: 'M4 11l8-6.5 8 6.5 M6 9.5V19h12V9.5',
};

export function TabBar() {
  const view = useStore((s) => s.view.kind);
  const pend = useStore((s) => pendingOf(s).length);
  const tabs: { k: 'nav' | 'shown' | 'approvals' | 'settings'; label: string; d: string; n?: number }[] = [
    { k: 'nav', label: 'Início', d: IC.home },
    { k: 'shown', label: 'Mostrado', d: IC.shown },
    { k: 'approvals', label: 'Aprovar', d: IC.check, n: pend },
    { k: 'settings', label: 'Definições', d: IC.gear },
  ];
  return (
    <nav className="tabbar" aria-label="Separadores" style={{ ['--i' as string]: Math.max(0, tabs.findIndex((t) => t.k === view)) }}>
      <i className="tab-pill" aria-hidden="true" />
      {tabs.map((t) => (
        <button key={t.k} className={view === t.k ? 'on' : ''} onClick={() => (t.k === 'nav' ? back() : open({ kind: t.k }))}>
          <span><Icon d={t.d} size={22} />{!!t.n && <i>{t.n}</i>}</span>{t.label}
        </button>
      ))}
    </nav>
  );
}

