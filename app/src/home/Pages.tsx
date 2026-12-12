// Páginas simples da barra lateral: Rotinas (com modelos do assistente) e Definições.
import { useState } from 'react';
import type { Routine } from '../../../shared/types.ts';
import { settingsSystems } from '../agent/systems.ts';
import { Rotinas, SettingsColumn } from '../overlays/SettingsPage.tsx';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { api, openSettings, useStore } from '../store.ts';

interface Template {
  id: string; icon: IconName; title: string; what: string;
  /** um valor que o modelo precisa (tema, site…) */
  ask?: { label: string; placeholder: string };
  prompt: (v: string) => string;
  schedule: Routine['schedule'];
  quiet?: boolean;
  needs?: string;
  central?: boolean;
}

const WEEKDAYS = [1, 2, 3, 4, 5];
const TEMPLATES: Template[] = [
  { id: 'brief', icon: 'sparkle', title: 'Morning briefing', what: 'Weekdays at 8:30: today’s calendar, urgent email and a few headlines.',
    prompt: () => 'Give me a short morning briefing: what is on my calendar today, anything urgent in my email, and 3 headlines that matter to me. Under 12 lines. Skip any part you have no access to and say so once.',
    schedule: { kind: 'daily', time: '08:30', days: WEEKDAYS }, needs: 'Calendar and email need a connector on the agent (Apps tab).' },
  { id: 'inbox', icon: 'bell', title: 'Watch my inbox', what: 'Every hour, only tells you when an email needs you.',
    prompt: () => 'Check my email for anything urgent or that needs a reply from me today. List only those, one line each: who, what, and a suggested reply. Never send anything.',
    schedule: { kind: 'interval', minutes: 60 }, quiet: true, needs: 'Needs an email connector on the agent (Apps tab).' },
  { id: 'news', icon: 'globe', title: 'News digest', what: 'Every evening, the day’s most important news on a topic.',
    ask: { label: 'Topic', placeholder: 'AI agents, F1, Portuguese startups…' },
    prompt: (v) => `Search the web and summarise today’s most important news about ${v || 'technology'}. 5 items at most, one or two lines each, with the source link.`,
    schedule: { kind: 'daily', time: '18:00' }, needs: 'The agent needs web access (Computer tab).' },
  { id: 'site', icon: 'activity', title: 'Keep an eye on a site', what: 'Every 30 minutes, only tells you if it is down or broken.',
    ask: { label: 'Address', placeholder: 'https://example.com' },
    prompt: (v) => `Check that ${v || 'the site'} loads and works (status, obvious errors, main page content). Report only if something is wrong, with what you saw.`,
    schedule: { kind: 'interval', minutes: 30 }, quiet: true },
  { id: 'standup', icon: 'users', title: 'Team stand-up', what: 'Weekdays at 9:00: what each agent did yesterday and what is blocked.', central: true,
    prompt: () => 'Write a short stand-up for my team: for each agent, what they finished yesterday, what they are doing, and anything blocked or waiting on me. Ask teammates if you need to.',
    schedule: { kind: 'daily', time: '09:00', days: WEEKDAYS } },
];

export function RoutinesPage() {
  const agents = useStore((s) => s.agents);
  const [open, setOpen] = useState<Template | null>(null);
  const [agentId, setAgentId] = useState('');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const pick = (t: Template) => {
    setOpen(t); setValue('');
    setAgentId((t.central ? agents.find((a) => a.central) : agents.find((a) => !a.central))?.id || agents[0]?.id || '');
  };
  const create = async () => {
    if (!open || !agentId || (open.ask && !value.trim())) return;
    setBusy(true);
    try {
      await api('POST', '/api/routines', { agentId, title: open.title + (value.trim() ? ` · ${value.trim().slice(0, 30)}` : ''), prompt: open.prompt(value.trim()), schedule: open.schedule, quiet: !!open.quiet });
      setOpen(null);
    } finally { setBusy(false); }
  };
  const who = agents.find((a) => a.id === agentId);
  return (
    <div className="page-wrap">
      <div className="rt-head">
        <h1>Routines</h1>
        <p>Work your agents do on their own, on a schedule, while the app runs on this computer. Quiet routines only show up when there is something to tell you.</p>
      </div>
      <section className="td-sec">
        <h2>Start from an idea</h2>
        <div className="td-grid">
          {TEMPLATES.map((t) => (
            <button key={t.id} className={`td-tile ${open?.id === t.id ? 'new' : ''}`} onClick={() => pick(t)} aria-expanded={open?.id === t.id}>
              <span className="td-tile-k"><Icon name={t.icon} size={13} />{t.quiet ? 'Only when there’s news' : 'Scheduled'}</span>
              <b>{t.title}</b>
              <small style={{ whiteSpace: 'normal' }}>{t.what}</small>
            </button>
          ))}
        </div>
        {open && (
          <div className="rt-form">
            <b>{open.title}</b>
            <label>Who does it
              <select value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.role}</option>)}
              </select>
            </label>
            {open.ask && <label>{open.ask.label}<input value={value} placeholder={open.ask.placeholder} onChange={(e) => setValue(e.target.value)} autoFocus /></label>}
            {open.needs && <p className="hint">{open.needs}</p>}
            <div className="rt-form-a">
              {who && <span className="rt-who"><Face shape={who.shape} color={who.color} size={22} paused />{who.name} starts a new conversation each time.</span>}
              <button className="btn sm ghost" onClick={() => setOpen(null)}>Cancel</button>
              <button className="btn sm primary" disabled={busy || (!!open.ask && !value.trim())} onClick={() => void create()}>Add routine</button>
            </div>
          </div>
        )}
      </section>
      <div className="page-col"><Rotinas /></div>
    </div>
  );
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
