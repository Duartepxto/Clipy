// Os sistemas que rodeiam um agente em foco. Cada um mostra um valor e um
// estado ao vivo e abre o seu painel. Rodam num revólver à volta do agente;
// o Clipy (agente central) leva também as definições gerais da app.
import type { Agent, SystemKey } from '../../../shared/types.ts';
import type { IconName } from '../ui/Icon.tsx';
import type { State } from '../store.ts';

export interface AgentSystem {
  key: SystemKey;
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
  return [
    // quem é
    { key: 'profile', icon: 'sliders', label: 'Ficha', value: a.central ? 'Agente central' : team ? `${team.chiefId === a.id ? 'Chief' : a.role} · ${team.name}` : short(a.role), status: short(a.tagline || 'sem personalidade', 26) },
    { key: 'engine', icon: 'sparkle', label: 'Engine', value: `${eng?.name || a.engine} · ${short(model, 14)}`, status: !eng?.installed ? 'não instalado' : busy ? 'a pensar' : l?.context ? `${k(l.context.used)} de ${k(l.context.size)}` : 'pronto', tone: !eng?.installed ? 'bad' : undefined },
    { key: 'memory', icon: 'read', label: 'Memória', value: a.engine === 'opencode' ? 'AGENTS.md' : 'CLAUDE.md', status: f.memoryLines === undefined ? 'notas que lê sempre' : f.memoryLines ? `${f.memoryLines} linhas` : 'vazia' },
    { key: 'skills', icon: 'code', label: 'Skills', value: f.skills === undefined ? '—' : f.skills ? `${f.skills} disponíveis` : 'nenhuma', status: 'saberes reutilizáveis' },
    { key: 'voice', icon: 'chat', label: 'Voz', value: a.speak ? 'Lê em voz alta' : 'Silencioso', status: a.voice ? short(a.voice, 24) : 'voz do sistema' },
    { key: 'usage', icon: 'gauge', label: 'Uso', value: f.weekTurns ? (f.weekCost ? `$${f.weekCost.toFixed(2)} esta semana` : `${k(f.weekTokens || 0)} tokens`) : 'semana calma', status: f.weekTurns ? `${f.weekTurns} respostas` : 'nada ainda' },
    { key: 'threads', icon: 'chat', label: 'Conversas', value: threads.length ? `${threads.length} ${threads.length === 1 ? 'conversa' : 'conversas'}` : 'nenhuma', status: busy ? `${l!.runningThreads.length} a correr` : 'histórico' },
    // o que faz
    { key: 'computer', icon: 'terminal', label: 'Computador', value: 'Este PC', status: short(a.cwd.split(/[\\/]/).slice(-2).join('/'), 24) },
    { key: 'browser', icon: 'globe', label: 'Browser', value: a.web === false ? 'Sem web' : 'Pode usar a web', status: a.web === false ? 'desligado' : 'pesquisa e abre páginas' },
    { key: 'apps', icon: 'sliders', label: 'Apps', value: a.mcpServers?.length ? `${a.mcpServers.length} ${a.mcpServers.length === 1 ? 'app' : 'apps'} + Clipy` : 'Ferramentas Clipy', status: 'servidores MCP' },
    { key: 'approvals', icon: 'check', label: 'Aprovações', value: level, status: l?.pending ? `${l.pending} à tua espera` : 'nada pendente', tone: l?.pending ? 'warn' : a.approvals === 'auto' ? 'bad' : undefined },
    { key: 'routines', icon: 'clock', label: 'Rotinas', value: routines.length ? `${routines.filter((r) => r.enabled).length} ativas` : 'nenhuma', status: nextR ? (nextR.schedule.kind === 'daily' ? `próxima às ${nextR.schedule.time}` : nextR.schedule.kind === 'once' ? 'uma vez, agendada' : `a cada ${nextR.schedule.minutes} min`) : 'trabalho sozinho' },
    { key: 'shown', icon: 'eye', label: 'Mostrou', value: shown.length ? `${shown.length} ${shown.length === 1 ? 'coisa' : 'coisas'}` : 'nada ainda', status: unseen ? `${unseen} por ver` : 'páginas, ficheiros, ecrã', tone: unseen ? 'warn' : undefined },
    { key: 'history', icon: 'undo', label: 'Histórico', value: 'alterações', status: 'com desfazer',  },
    { key: 'activity', icon: 'users', label: 'Atividade', value: busy ? 'A trabalhar' : l?.state === 'stalled' ? 'Parou com erro' : 'Livre', status: l?.bubble ? short(l.bubble, 26) : 'tudo o que fez', tone: l?.state === 'stalled' ? 'bad' : busy ? 'good' : undefined },
    ...(a.central ? [
      { key: 'me', icon: 'users', label: 'Tu e preferências', value: s.profile.name || 'sem nome', status: `${s.settings.parallelThreads} em paralelo`, global: true },
      { key: 'keys', icon: 'terminal', label: 'Engines e chaves', value: `${s.engines.filter((e) => e.installed).length} de ${s.engines.length} instaladas`, status: `${Object.values(s.settings.keys).filter(Boolean).length} chaves`, global: true },
      { key: 'phone', icon: 'phone', label: 'Telemóvel', value: 'em breve', status: 'emparelhar por QR', global: true },
      { key: 'data', icon: 'gauge', label: 'Dados e registo', value: 'cópias, uso, registo', status: 'tudo no teu PC', global: true },
      { key: 'about', icon: 'info', label: 'Ajuda e sobre', value: `v${s.host.version}`, status: 'tour e atalhos', global: true },
    ] as AgentSystem[] : []),
  ];
}
