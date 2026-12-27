// Ideias de rotina para o assistente pessoal (aparecem em Definições → Rotinas).
import { useState } from 'react';
import type { Routine, RoutineCheck } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { api, useStore } from '../store.ts';

interface Template {
  id: string; icon: IconName; title: string; what: string;
  /** um valor que o modelo precisa (tema, site…) */
  ask?: { label: string; placeholder: string };
  prompt: (v: string) => string;
  schedule: Routine['schedule'];
  quiet?: boolean;
  light?: boolean;
  /** o que o computador vê sozinho antes de acordar o agente */
  check?: (v: string) => RoutineCheck;
  needs?: string;
  central?: boolean;
}

const WEEKDAYS = [1, 2, 3, 4, 5];
const TEMPLATES: Template[] = [
  { id: 'brief', icon: 'sparkle', title: 'Morning briefing', what: 'Weekdays at 8:30: today’s calendar, urgent email and a few headlines.',
    prompt: () => 'Give me a short morning briefing: what is on my calendar today, anything urgent in my email, and 3 headlines that matter to me. Under 12 lines. Skip any part you have no access to and say so once.',
    schedule: { kind: 'daily', time: '08:30', days: WEEKDAYS }, needs: 'Calendar and email need a connector on the agent (Apps tab).' },
  { id: 'inbox', icon: 'bell', title: 'Watch my inbox', what: 'Looks every hour and only calls the agent when there is new mail.',
    prompt: () => 'Check my email for anything urgent or that needs a reply from me today. List only those, one line each: who, what, and a suggested reply. Never send anything.',
    schedule: { kind: 'interval', minutes: 60 }, quiet: true, light: true, check: () => ({ kind: 'mail' }), needs: 'Needs an email connector on the agent (Apps tab).' },
  { id: 'news', icon: 'globe', title: 'News digest', what: 'Every evening, the day’s most important news on a topic.',
    ask: { label: 'Topic', placeholder: 'AI agents, F1, Portuguese startups…' },
    prompt: (v) => `Search the web and summarise today’s most important news about ${v || 'technology'}. 5 items at most, one or two lines each, with the source link.`,
    schedule: { kind: 'daily', time: '18:00' }, needs: 'The agent needs web access (Computer tab).' },
  { id: 'site', icon: 'activity', title: 'Keep an eye on a site', what: 'Looks every 30 minutes and only calls the agent when something changed.',
    ask: { label: 'Address', placeholder: 'https://example.com' },
    prompt: (v) => `Check that ${v || 'the site'} loads and works (status, obvious errors, main page content). Report only if something is wrong, with what you saw.`,
    schedule: { kind: 'interval', minutes: 30 }, quiet: true, light: true, check: (v) => ({ kind: 'site', url: v }) },
  { id: 'standup', icon: 'users', title: 'Team stand-up', what: 'Weekdays at 9:00: what each agent did yesterday and what is blocked.', central: true,
    prompt: () => 'Write a short stand-up for my team: for each agent, what they finished yesterday, what they are doing, and anything blocked or waiting on me. Ask teammates if you need to.',
    schedule: { kind: 'daily', time: '09:00', days: WEEKDAYS } },
];

export function RoutineIdeas() {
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
      await api('POST', '/api/routines', { agentId, title: open.title + (value.trim() ? ` · ${value.trim().slice(0, 30)}` : ''), prompt: open.prompt(value.trim()), schedule: open.schedule, quiet: !!open.quiet, light: !!open.light, check: open.check?.(value.trim()) });
      setOpen(null);
    } finally { setBusy(false); }
  };
  const who = agents.find((a) => a.id === agentId);
  return (
    <>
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
    </>
  );
}
