// Páginas simples da barra lateral: Rotinas e Definições.
import { settingsSystems } from '../agent/systems.ts';
import { Rotinas, SettingsColumn } from '../overlays/SettingsPage.tsx';
import { Icon } from '../ui/Icon.tsx';
import { openSettings, useStore } from '../store.ts';

export function RoutinesPage() {
  return <div className="page-wrap"><div className="page-col"><Rotinas /></div></div>;
}

/** Definições: a lista de secções à esquerda, a secção escolhida à direita. */
export function SettingsPageView() {
  const state = useStore((s) => s);
  const tab = useStore((s) => s.ui.settingsTab);
  const items = settingsSystems(state).filter((i) => i.key !== 'rotinas');
  const current = items.some((i) => i.key === tab) ? tab : 'agentes';
  return (
    <div className="page-wrap set-page">
      <nav className="set-nav" aria-label="Settings">
        <h1>Settings</h1>
        {items.map((i) => (
          <button key={i.key} className={current === i.key ? 'on' : ''} aria-current={current === i.key ? 'page' : undefined} onClick={() => openSettings(i.key)}>
            <Icon name={i.icon} size={15} /><span>{i.label}</span>{i.tone === 'warn' && <em aria-label="needs attention" />}
          </button>
        ))}
      </nav>
      <div className="page-col"><SettingsColumn tab={current} /></div>
    </div>
  );
}
