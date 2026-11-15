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
  const level = { ask: 'Pede tudo', edits: 'Edita sozinho', auto: 'Autónomo' }[a.approvals];
  const apps = (a.mcpServers?.length || 0) + 1;
  return [
    { key: 'profile', icon: 'users', label: 'Perfil', value: a.central ? 'Agente central' : team ? `${team.chiefId === a.id ? 'Chief' : short(a.role, 14)} · ${team.name}` : short(a.role), status: short(a.tagline || 'ficha, voz e histórico', 26) },
    { key: 'engine', icon: 'cpu', label: 'Engine', value: `${eng?.name || a.engine} · ${short(model, 14)}`, status: !eng?.installed ? 'não instalado' : busy ? 'a pensar' : l?.context ? `${k(l.context.used)} de ${k(l.context.size)}` : 'pronto', tone: !eng?.installed ? 'bad' : undefined },
    { key: 'computer', icon: 'screen', label: 'Computador', value: a.web === false ? 'Este PC · sem web' : 'Este PC · com web', status: short(a.cwd.split(/[\\/]/).slice(-2).join('/'), 24) },
    { key: 'apps', icon: 'sliders', label: 'Apps', value: `${apps} ${apps === 1 ? 'app' : 'apps'}${f.skills ? ` · ${f.skills} skills` : ''}`, status: 'MCP e skills' },
    { key: 'approvals', icon: 'shield', label: 'Aprovações', value: level, status: l?.pending ? `${l.pending} à tua espera` : 'nada pendente', tone: l?.pending ? 'warn' : a.approvals === 'auto' ? 'bad' : undefined },
    { key: 'routines', icon: 'clock', label: 'Rotinas', value: routines.length ? `${routines.filter((r) => r.enabled).length} ativas` : 'nenhuma', status: nextR ? (nextR.schedule.kind === 'daily' ? `próxima às ${nextR.schedule.time}` : nextR.schedule.kind === 'once' ? 'uma vez, agendada' : `a cada ${nextR.schedule.minutes} min`) : 'trabalho sozinho' },
    { key: 'memory', icon: 'read', label: 'Memória', value: a.engine === 'opencode' ? 'AGENTS.md' : 'CLAUDE.md', status: f.memoryLines === undefined ? 'notas que lê sempre' : f.memoryLines ? `${f.memoryLines} linhas` : 'vazia' },
    { key: 'activity', icon: 'clipboard', label: 'Atividade', value: busy ? 'A trabalhar' : l?.state === 'stalled' ? 'Parou com erro' : threads.length ? `${threads.length} ${threads.length === 1 ? 'conversa' : 'conversas'}` : 'Livre', status: unseen ? `${unseen} por ver` : f.weekTurns ? `${f.weekTurns} respostas na semana` : 'conversas e o que mostrou', tone: l?.state === 'stalled' ? 'bad' : unseen ? 'warn' : busy ? 'good' : undefined },
    ...(a.central ? [
      { key: 'settings', icon: 'gear', label: 'Definições', value: 'Tu e a app', status: 'engines, chaves, aspeto…', global: true },
    ] as AgentSystem[] : []),
  ];
}

/** As definições, à volta do Clipy quando abres a roda (como o "You" do Orbit). */
export const SETTINGS_KEYS = ['rotinas', 'engines', 'chaves', 'telemovel', 'aparencia', 'chat', 'agentes', 'uso', 'dados', 'sobre'] as const;
export type SettingsKey = typeof SETTINGS_KEYS[number];
const THEME_NAME: Record<string, string> = { brasa: 'Brasa', noite: 'Noite estrelada', 'por-do-sol': 'Pôr do sol', aurora: 'Aurora', oceano: 'Oceano' };
export function settingsSystems(s: State): AgentSystem[] {
  const ready = s.engines.filter((e) => e.installed && e.signedIn !== false).length;
  const keys = Object.values(s.settings.keys).filter(Boolean).length;
  return [
    { key: 'rotinas', icon: 'clock', label: 'Rotinas', value: s.routines.length ? `${s.routines.filter((r) => r.enabled).length} ligadas` : 'Nenhuma', status: 'trabalho agendado' },
    { key: 'engines', icon: 'cpu', label: 'Engines', value: `${ready} de ${s.engines.length} prontas`, status: s.engines.map((e) => e.name).join(' · '), tone: ready ? undefined : 'warn' },
    { key: 'chaves', icon: 'key', label: 'Chaves', value: keys ? `${keys} ${keys === 1 ? 'chave' : 'chaves'}` : 'Nenhuma', status: 'APIs e ditado' },
    { key: 'telemovel', icon: 'phone', label: 'Telemóvel', value: s.settings.phoneAccess ? 'Acesso ligado' : 'Desligado', status: 'Android e navegador' },
    { key: 'aparencia', icon: 'sparkle', label: 'Aparência', value: THEME_NAME[s.settings.theme] || s.settings.theme, status: `${s.settings.fontSize}px${s.settings.reduceMotion ? ' · sem movimento' : ''}` },
    { key: 'chat', icon: 'chat', label: 'Chat e avisos', value: s.settings.notifications ? 'Avisos ligados' : 'Sem avisos', status: s.settings.sendKey === 'enter' ? 'Enter envia' : 'Ctrl Enter envia' },
    { key: 'agentes', icon: 'sliders', label: 'Agentes', value: `${s.settings.parallelThreads} em paralelo`, status: `novos no ${s.engines.find((e) => e.id === s.settings.defaultEngine)?.name || s.settings.defaultEngine}` },
    { key: 'uso', icon: 'gauge', label: 'Uso', value: 'Últimos 7 dias', status: 'por agente' },
    { key: 'dados', icon: 'folder', label: 'Dados', value: 'No teu computador', status: 'cópias e registo' },
    { key: 'sobre', icon: 'info', label: 'Sobre', value: `Clipy v${s.host.version}`, status: 'atalhos e tour' },
  ];
}
