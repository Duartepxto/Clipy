import './home.css';
// Barra lateral: as páginas da app (Hoje, Equipa, Rotinas) e os agentes à mão.
// A seleção é uma volta de arame (ver brand/BRAND.md → O arame).
import type { Agent } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { goTo, openAgent, openChannel, openProject, openSettings, setUi, useStore, type UiState } from '../store.ts';
import { newProject } from './Project.tsx';

const STATE_DOT: Record<string, string> = { work: 'var(--c-mint)', talk: 'var(--c-mint)', ask: 'var(--c-amber)', stalled: 'var(--c-red)' };

export function Sidebar() {
  const ui = useStore((s) => s.ui);
  const agents = useStore((s) => s.agents);
  const teams = useStore((s) => s.teams);
  const channels = useStore((s) => s.channels);
  const projects = useStore((s) => s.projects);
  const live = useStore((s) => s.live);
  const pending = Object.values(live).reduce((n, l) => n + (l.pending || 0), 0);
  const routinesOn = useStore((s) => s.routines.filter((r) => r.enabled).length);
  const page = ui.focus || ui.channel ? null : ui.newAgent || ui.newChannel ? null : ui.view;

  const nav: { view: UiState['view']; label: string; icon: IconName; badge?: number; hint?: string }[] = [
    { view: 'today', label: 'Today', icon: 'sparkle', badge: pending || undefined },
    { view: 'team', label: 'Team', icon: 'users' },
    { view: 'routines', label: 'Routines', icon: 'clock', hint: routinesOn ? String(routinesOn) : undefined },
  ];
  // agentes por equipa, o central primeiro
  const central = agents.filter((a) => a.central);
  const byTeam = teams.map((t) => ({ t, list: agents.filter((a) => !a.central && a.teamId === t.id) })).filter((g) => g.list.length);
  const loose = agents.filter((a) => !a.central && !teams.some((t) => t.id === a.teamId));

  const agentRow = (a: Agent) => {
    const st = live[a.id]?.state || 'idle';
    return (
      <button key={a.id} className={`sb-agent ${ui.focus === a.id ? 'on' : ''}`} onClick={() => openAgent(a.id)} title={live[a.id]?.label || a.role}>
        <Face shape={a.shape} color={a.color} size={22} state={st} paused />
        <span>{a.name}</span>
        {STATE_DOT[st] && <i style={{ background: STATE_DOT[st] }} aria-label={st} />}
      </button>
    );
  };

  return (
    <nav className="sidebar" aria-label="Clipy">
      <div className="sb-nav">
        {nav.map((n) => (
          <button key={n.view} className={`sb-item ${page === n.view ? 'on' : ''}`} onClick={() => goTo(n.view)} aria-current={page === n.view ? 'page' : undefined}>
            <Icon name={n.icon} size={15} /><span>{n.label}</span>
            {n.badge ? <em>{n.badge}</em> : n.hint ? <small>{n.hint}</small> : null}
          </button>
        ))}
      </div>

      <div className="sb-scroll">
        <div className="sb-h"><span>Projects</span><button className="icon-btn" title="New project from a folder" onClick={() => void newProject()}><Icon name="plus" size={13} /></button></div>
        {projects.map((p) => (
          <button key={p.id} className={`sb-agent ${ui.view === 'project' && ui.project === p.id && !ui.focus && !ui.channel ? 'on' : ''}`} onClick={() => openProject(p.id)} title={p.path}>
            <span className="sb-hash"><Icon name="folder" size={14} /></span><span>{p.name}</span>
          </button>
        ))}
        {!projects.length && <button className="sb-agent sb-ghost" onClick={() => void newProject()}><span className="sb-hash"><Icon name="plus" size={13} /></span><span>Add a project folder</span></button>}
        <div className="sb-h"><span>Agents</span><button className="icon-btn" title="New agent" onClick={() => setUi({ newAgent: { teamId: null }, settings: false, newChannel: false })}><Icon name="plus" size={13} /></button></div>
        {central.map(agentRow)}
        {byTeam.map(({ t, list }) => (
          <div key={t.id} className="sb-team"><div className="sb-team-h">{t.name}</div>{list.map(agentRow)}</div>
        ))}
        {loose.map(agentRow)}
        {!!channels.length && (
          <>
            <div className="sb-h"><span>Channels</span><button className="icon-btn" title="New channel" onClick={() => setUi({ newChannel: true, newAgent: null })}><Icon name="plus" size={13} /></button></div>
            {channels.map((c) => (
              <button key={c.id} className={`sb-agent ${ui.channel === c.id ? 'on' : ''}`} onClick={() => openChannel(c.id)}><span className="sb-hash">#</span><span>{c.name}</span></button>
            ))}
          </>
        )}
      </div>

      <div className="sb-foot">
        <button className={`sb-item ${ui.view === 'settings' && !ui.focus && !ui.channel ? 'on' : ''}`} onClick={() => openSettings()}><Icon name="gear" size={15} /><span>Settings</span></button>
      </div>
    </nav>
  );
}
