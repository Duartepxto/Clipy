// Baby-seat: pedidos de permissão estruturados (clipy_request_permission).
//
// Um agente que quer fazer algo sensível descreve o pedido (ação, porquê, impacto).
// O Clipy — o agente central — decide pelas regras abaixo, sem conversa:
//   · reversível + local + dentro do âmbito do agente, sem nada de alto risco → aprova sozinho;
//   · tudo o resto → escala para ti pelo cartão de aprovação (computador, telemóvel, caixa de entrada).
// Nada disto passa por mensagens de chat. Ver docs/BABY-SEAT.md.
import { homedir } from 'node:os';
import { isAbsolute, relative, resolve } from 'node:path';
import type { Agent } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { askUser } from './runtime.ts';
import { db, findAgent, logActivity } from './store.ts';

export interface PermissionRequest {
  action: string;
  why: string;
  impact: string;
  /** dá para desfazer (ex.: git, ficheiro com cópia, algo que se apaga a seguir) */
  reversible?: boolean;
  /** fica neste computador (não envia, publica, paga nem mexe em contas) */
  local?: boolean;
  /** dentro do trabalho e da pasta do agente */
  inScope?: boolean;
  /** caminhos que a ação toca */
  paths?: string[];
  /** comando exato, se for um comando */
  command?: string;
}

export interface PermissionDecision { approved: boolean; by: 'clipy' | 'user' | 'timeout'; reason: string }

/** Coisas que nunca se aprovam sozinhas, mesmo que o agente diga que são reversíveis. */
const HIGH_RISK: [RegExp, string][] = [
  [/\b(rm\s+-rf|rmdir\s+\/s|del\s+\/[sq]|remove-item\b[^\n]*-recurse|format\b|mkfs|diskpart|shred)\b/i, 'deletes files in bulk'],
  [/\b(delete|apagar|eliminar|wipe|drop\s+(table|database)|truncate)\b/i, 'deletes something'],
  [/\b(git\s+push|push\b.*(origin|github)|force[- ]push|publish|deploy|release|npm\s+publish|upload)\b/i, 'publishes or pushes outside this computer'],
  [/\b(send|enviar|email|e-mail|sms|whatsapp|tweet|post(ar)?\b|message\s+(someone|a person))\b/i, 'sends something to people'],
  [/\b(pay|payment|purchase|buy|comprar|pagar|checkout|subscribe|transfer|invoice|crypto|wallet)\b/i, 'involves money'],
  [/\b(password|passwd|credential|secret|api[_ -]?key|token|ssh[- ]key|\.env\b|keychain|cookie)\b/i, 'touches credentials'],
  [/\b(sudo|runas|administrator|regedit|registry|reg\s+add|set-executionpolicy|firewall|defender|uac|chmod\s+777|chown)\b/i, 'changes system or security settings'],
  // dependências de desenvolvimento do projeto (npm i, pip install num venv…) podem; software no sistema não
  [/\b(winget|choco|scoop|brew\s+install|apt(-get)?\s+install|msiexec|setup\.exe|install(er)?\s+(the\s+)?(app|program|driver)|npm\s+i(nstall)?\s+(-g|--global)|pip\s+install\s+(--user|--global)|pipx\s+install)\b/i, 'installs software on the system'],
  [/\b(driver|bios|uefi|bcdedit|partition|reinstall)\b/i, 'touches drivers, firmware or the system install'],
  [/\b(production|prod\b|live\s+(site|server|database)|customers?)\b/i, 'touches production or other people'],
];

const inside = (dir: string, abs: string) => { const rel = relative(dir, abs); return !rel.startsWith('..') && !isAbsolute(rel); };
/** Pastas do utilizador onde não se escreve sem perguntar (credenciais e configuração de apps). */
const PRIVATE = /[\\/](\.ssh|\.gnupg|\.aws|\.azure|\.kube|\.docker|\.claude|\.clipy|\.config|AppData|Library)([\\/]|$)/i;

/**
 * Caminho que sai do sítio onde o agente pode mexer: a pasta dele, ou outra pasta
 * do utilizador (fora das pastas privadas). Fora da pasta do utilizador, nunca.
 */
function outside(agent: Agent, paths: string[] | undefined): string | null {
  const home = homedir();
  for (const p of paths || []) {
    const abs = isAbsolute(p) ? p : resolve(agent.cwd, p);
    if (inside(agent.cwd, abs)) continue;
    if (inside(home, abs) && !PRIVATE.test(abs.slice(home.length))) continue;
    return abs;
  }
  return null;
}

/** Decisões já tomadas nesta conversa: o mesmo pedido não volta a perguntar (até ao fim da tarefa). */
const decided = new Map<string, Map<string, boolean>>();
const keyOf = (r: PermissionRequest) => `${r.action}\n${r.command || ''}\n${(r.paths || []).join('|')}`.toLowerCase().replace(/\s+/g, ' ').trim();

/** As regras do Clipy: devolve a razão para escalar, ou null se pode aprovar sozinho. */
export function needsUser(agent: Agent, r: PermissionRequest): string | null {
  if (r.reversible !== true) return 'it can’t be undone (or the agent didn’t say it can)';
  if (r.local !== true) return 'it reaches outside this computer';
  if (r.inScope !== true) return 'it’s outside the agent’s job';
  const out = outside(agent, r.paths);
  if (out) return `it touches ${out}, outside ${agent.name}’s folder and your own folders`;
  const text = `${r.action}\n${r.impact}\n${r.command || ''}`;
  for (const [re, why] of HIGH_RISK) if (re.test(text)) return `it ${why}`;
  return null;
}

export async function requestPermission(ctx: { agentId: string; threadId: string }, r: PermissionRequest): Promise<PermissionDecision> {
  const agent = findAgent(ctx.agentId);
  if (!agent) return { approved: false, by: 'clipy', reason: 'unknown agent' };
  const central = db.agents.find((a) => a.central);
  // o pedido viaja até ao Clipy no mapa (só o desenho; não é uma mensagem)
  if (central && central.id !== agent.id) bus.emit({ type: 'handoff', from: agent.id, to: central.id, text: `permission: ${r.action.slice(0, 60)}` });

  const escalate = needsUser(agent, r);
  const before = escalate ? decided.get(ctx.threadId)?.get(keyOf(r)) : undefined;
  if (before !== undefined) {
    logActivity({ kind: 'permission', agentId: agent.id, text: `Clipy reused your earlier answer for ${agent.name}: ${r.action} (${before ? 'allowed' : 'denied'})` });
    return { approved: before, by: 'user', reason: `you already ${before ? 'allowed' : 'denied'} this in this conversation` };
  }
  if (!escalate) {
    const d: PermissionDecision = { approved: true, by: 'clipy', reason: 'reversible, local and within the agent’s job' };
    logActivity({ kind: 'permission', agentId: agent.id, text: `Clipy allowed ${agent.name}: ${r.action} (${d.reason})` });
    if (central && central.id !== agent.id) bus.emit({ type: 'handoff', from: central.id, to: agent.id, text: 'allowed' });
    return d;
  }

  const detail = [
    `Why: ${r.why}`,
    `Impact: ${r.impact}`,
    r.command ? `Command: ${r.command}` : '',
    r.paths?.length ? `Paths: ${r.paths.join(', ')}` : '',
    `Reversible: ${r.reversible ? 'yes' : 'no'} · Local: ${r.local ? 'yes' : 'no'} · In scope: ${r.inScope ? 'yes' : 'no'}`,
    `Clipy is asking you because ${escalate}.`,
  ].filter(Boolean).join('\n');
  const answer = await Promise.race([
    askUser(ctx.threadId, `${agent.name} wants to: ${r.action.slice(0, 120)}`, detail, 'clipy_request_permission'),
    new Promise<null>((ok) => setTimeout(() => ok(null), 30 * 60_000)),
  ]);
  const d: PermissionDecision = answer === null
    ? { approved: false, by: 'timeout', reason: 'no answer in 30 minutes' }
    : { approved: answer, by: 'user', reason: answer ? 'allowed on the card' : 'denied on the card' };
  if (answer !== null) {
    if (!decided.has(ctx.threadId)) decided.set(ctx.threadId, new Map());
    decided.get(ctx.threadId)!.set(keyOf(r), answer);
  }
  logActivity({ kind: 'permission', agentId: agent.id, text: `${d.by === 'user' ? (d.approved ? 'You allowed' : 'You denied') : 'Expired'} ${agent.name}: ${r.action} (escalated: ${escalate})` });
  if (central && central.id !== agent.id) bus.emit({ type: 'handoff', from: central.id, to: agent.id, text: d.approved ? 'allowed' : 'denied' });
  return d;
}

/** Confirmação tua (cartão) para ações do Clipy sobre a própria app. */
export async function confirmAppChange(ctx: { threadId: string }, title: string, detail: string): Promise<boolean> {
  const ok = await Promise.race([
    askUser(ctx.threadId, title, detail, 'clipy_manage'),
    new Promise<boolean>((done) => setTimeout(() => done(false), 30 * 60_000)),
  ]);
  return ok;
}
