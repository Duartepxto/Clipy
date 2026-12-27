// Barra flutuante em baixo, só com ícones: Hoje, Mostrado, falar com o Clipy, Aprovar e tu (definições).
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
  const me = useStore((s) => (s.profile.name || 'C').trim().charAt(0).toUpperCase());
  const clipy = useStore((s) => s.agents.find((a) => a.central));
  const pend = useStore((s) => pendingOf(s).length);
  const tabs: { k: 'nav' | 'shown' | 'clipy' | 'approvals' | 'settings'; label: string; d: string; n?: number }[] = [
    { k: 'nav', label: 'Today', d: IC.home },
    { k: 'shown', label: 'Shown', d: IC.shown },
    { k: 'clipy', label: 'Talk to Clipy', d: '' },
    { k: 'approvals', label: 'Approve', d: IC.check, n: pend },
    { k: 'settings', label: 'Settings', d: IC.gear },
  ];
  return (
    <nav className="tabbar" aria-label="Tabs" style={{ ['--i' as string]: Math.max(0, tabs.findIndex((t) => t.k === view)) }}>
      <i className="tab-pill" aria-hidden="true" />
      {tabs.map((t) => (
        <button key={t.k} className={view === t.k ? 'on' : ''} aria-label={t.n ? `${t.label}, ${t.n} waiting` : t.label} aria-current={view === t.k ? 'page' : undefined}
          onClick={() => (t.k === 'nav' ? back() : t.k === 'clipy' ? clipy && open({ kind: 'chat', key: clipy.id }) : open({ kind: t.k }))}>
          <span>{t.k === 'clipy' ? <img src="./logo-mark.svg" alt="" height={34} /> : t.k === 'settings' ? <b className="tab-me">{me}</b> : <Icon d={t.d} size={25} />}{!!t.n && <i>{t.n}</i>}</span>
        </button>
      ))}
    </nav>
  );
}

