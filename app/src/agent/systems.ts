// Os sistemas que rodeiam um agente em foco: oito câmaras de revólver, cada
// uma com ícone, nome, valor e estado ao vivo. Os sistemas parecidos estão
// juntos em separadores (ex.: Atividade = atividade, conversas, o que mostrou,
// uso). O Clipy (agente central) leva ainda a entrada para as definições.
import type { Agent, SystemKey } from '../../../shared/types.ts';
import type { IconName } from '../ui/Icon.tsx';
import type { State } from '../store.ts';

export interface AgentSystem {
  key: SystemKey | string;
  icon: IconName;
  label: string;
  value: string;
  status: string;
  /** definição geral da app (só no Clipy) */
  global?: boolean;
  tone?: 'warn' | 'bad' | 'good';
}

export interface Facts {
  skills?: number;
  memoryLines?: number;
  weekTokens?: number;
  weekCost?: number;
  weekTurns?: number;
}

const short = (s: string, n = 22) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const k = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

export function agentSystems(a: Agent, s: State, f: Facts): AgentSystem[] {
  const l = s.live[a.id];
  const eng = s.engines.find((e) => e.id === a.engine);
  const model = eng?.models.find((m) => m.id === a.model)?.name.replace(/\s*\(.*\)/, '') || a.model;
  const team = s.teams.find((t) => t.id === a.teamId);
  const threads = s.threads.filter((t) => t.agentId === a.id);
  const routines = s.routines.filter((r) => r.agentId === a.id);
  const shown = s.artifacts.filter((x) => x.agentId === a.id);
  const unseen = shown.filter((x) => !s.ui.seen[x.id]).length;
  const busy = !!l?.runningThreads.length;
  const nextR = routines.find((r) => r.enabled);
  const level = { ask: 'Asks first', edits: 'Edits alone', auto: 'Autonomous' }[a.approvals];
  const apps = (a.mcpServers?.length || 0) + 1;
  return [
    { key: 'profile', icon: 'users', label: 'Profile', value: a.central ? 'Central agent' : team ? `${team.chiefId === a.id ? 'Chief' : short(a.role, 14)} · ${team.name}` : short(a.role), status: short(a.tagline || 'details, voice and history', 26) },
    { key: 'engine', icon: 'cpu', label: 'Engine', value: `${eng?.name || a.engine} · ${short(model, 14)}`, status: !eng?.installed ? 'not installed' : busy ? 'thinking' : l?.context?.size ? `${k(l.context.used)} of ${k(l.context.size)}` : 'ready', tone: !eng?.installed ? 'bad' : undefined },
    { key: 'computer', icon: 'screen', label: 'Computer', value: a.web === false ? 'This PC · no web' : 'This PC · with web', status: short(a.cwd.split(/[\\/]/).slice(-2).join('/'), 24) },
    { key: 'apps', icon: 'sliders', label: 'Apps', value: `${apps} ${apps === 1 ? 'app' : 'apps'}${f.skills ? ` · ${f.skills} skills` : ''}`, status: 'MCP and skills' },
    { key: 'approvals', icon: 'shield', label: 'Approvals', value: level, status: l?.pending ? `${l.pending} waiting for you` : 'nothing pending', tone: l?.pending ? 'warn' : a.approvals === 'auto' ? 'bad' : undefined },
    { key: 'routines', icon: 'clock', label: 'Routines', value: routines.length ? `${routines.filter((r) => r.enabled).length} active` : 'none', status: nextR ? (nextR.schedule.kind === 'hook' ? 'when called' : nextR.schedule.kind === 'daily' ? `next at ${nextR.schedule.time}` : nextR.schedule.kind === 'once' ? 'once, scheduled' : `every ${nextR.schedule.minutes} min`) : 'work on its own' },
    { key: 'memory', icon: 'read', label: 'Memory', value: a.engine === 'claude' ? 'CLAUDE.md' : 'AGENTS.md', status: f.memoryLines === undefined ? 'notes it always reads' : f.memoryLines ? `${f.memoryLines} lines` : 'empty' },
    { key: 'activity', icon: 'clipboard', label: 'Activity', value: busy ? 'Working' : l?.state === 'stalled' ? 'Stopped with an error' : threads.length ? `${threads.length} ${threads.length === 1 ? 'conversation' : 'conversations'}` : 'Free', status: unseen ? `${unseen} unseen` : f.weekTurns ? `${f.weekTurns} replies this week` : 'conversations and what it showed', tone: l?.state === 'stalled' ? 'bad' : unseen ? 'warn' : busy ? 'good' : undefined },
    ...(a.central ? [
      { key: 'settings', icon: 'gear', label: 'Settings', value: 'You and the app', status: 'engines, keys, look…', global: true },
    ] as AgentSystem[] : []),
  ];
}

/** As definições, à volta do Clipy quando abres a roda (como o "You" do Orbit). */
export const SETTINGS_KEYS = ['rotinas', 'engines', 'chaves', 'telemovel', 'aparencia', 'chat', 'agentes', 'uso', 'dados', 'sobre'] as const;
export type SettingsKey = typeof SETTINGS_KEYS[number];
const THEME_NAME: Record<string, string> = { brasa: 'Ember', noite: 'Starry night', 'por-do-sol': 'Sunset', aurora: 'Aurora', oceano: 'Ocean' };
export function settingsSystems(s: State): AgentSystem[] {
  const ready = s.engines.filter((e) => e.installed && e.signedIn !== false).length;
  const keys = Object.values(s.settings.keys).filter(Boolean).length;
  return [
    { key: 'rotinas', icon: 'clock', label: 'Routines', value: s.routines.length ? `${s.routines.filter((r) => r.enabled).length} on` : 'None', status: 'scheduled work' },
    { key: 'engines', icon: 'cpu', label: 'Engines', value: `${ready} of ${s.engines.length} ready`, status: s.engines.map((e) => e.name).join(' · '), tone: ready ? undefined : 'warn' },
    { key: 'chaves', icon: 'key', label: 'Keys', value: keys ? `${keys} ${keys === 1 ? 'key' : 'keys'}` : 'None', status: 'APIs and dictation' },
    { key: 'telemovel', icon: 'phone', label: 'Linked devices', value: s.settings.phoneAccess ? 'Access on' : 'Off', status: 'Phone and Windows' },
    { key: 'aparencia', icon: 'sparkle', label: 'Appearance', value: THEME_NAME[s.settings.theme] || s.settings.theme, status: `${s.settings.fontSize}px${s.settings.reduceMotion ? ' · no motion' : ''}` },
    { key: 'chat', icon: 'chat', label: 'Chat & alerts', value: s.settings.notifications ? 'Alerts on' : 'No alerts', status: s.settings.sendKey === 'enter' ? 'Enter sends' : 'Ctrl Enter sends' },
    { key: 'agentes', icon: 'sliders', label: 'Agents', value: `${s.settings.parallelThreads} in parallel`, status: `new ones on ${s.engines.find((e) => e.id === s.settings.defaultEngine)?.name || s.settings.defaultEngine}` },
    { key: 'uso', icon: 'gauge', label: 'Usage', value: 'Last 7 days', status: 'by agent' },
    { key: 'dados', icon: 'folder', label: 'Data', value: 'On your computer', status: 'backups and log' },
    { key: 'sobre', icon: 'info', label: 'About', value: `Clipy v${s.host.version}`, status: 'shortcuts and tour' },
  ];
}
