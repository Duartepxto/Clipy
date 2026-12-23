// Baby-seat: pedidos de permissão estruturados (clipy_request_permission).
//
// Um agente que quer fazer algo sensível descreve o pedido (ação, porquê, impacto).
// O Clipy — o agente central — decide pelas regras abaixo, sem conversa:
//   · reversível + local + dentro do âmbito do agente, sem nada de alto risco → aprova sozinho;
//   · tudo o resto → escala para ti pelo cartão de aprovação (computador, telemóvel, caixa de entrada).
// Nada disto passa por mensagens de chat. Ver docs/BABY-SEAT.md.
import type { Agent } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { assignedRead, checkedPath, inside, localPath } from './permission-scope.ts';
import { askUser, askUserDecision } from './runtime.ts';
import { db, findAgent, findThread, logActivity } from './store.ts';

export interface PermissionRequest {
  action: string;
  why: string;
  impact: string;
  /** dá para desfazer (ex.: git, ficheiro com cópia, algo que se apaga a seguir) */
  reversible?: boolean;
  /** fica neste computador (não envia, publica, paga nem mexe em contas) */
  local?: boolean;
  /** avaliação do agente; o servidor verifica o âmbito dos caminhos */
  inScope?: boolean;
  /** caminhos que a ação toca */
  paths?: string[];
  /** comando exato, se for um comando */
  command?: string;
}

export interface PermissionDecision { approved: boolean; by: 'clipy' | 'user'; reason: string }

/** Coisas que nunca se aprovam sozinhas, mesmo que o agente diga que são reversíveis. */
const HIGH_RISK: [RegExp, string][] = [
  [/\b(rm\s+-rf|rmdir\s+\/s|del\s+\/[sq]|remove-item\b[^\n]*-recurse|format\b|mkfs|diskpart|shred)\b/i, 'deletes files in bulk'],
  [/\b(delete|deletar|apagar|eliminar|destruir|wipe|drop\s+(table|database)|truncate|remove-item|clear-content|git\s+(clean|reset\s+--hard|restore)|rm|rmdir|del|erase)\b|\b(overwrite|sobrescrever)\b/i, 'deletes or overwrites something'],
  [/\b(git\b[^\n]*\bpush|push\b.*(origin|github)|force[- ]push|publish|publicar|deploy|release|upload|curl|invoke-(webrequest|restmethod)|scp|sftp|rsync)\b/i, 'publishes or reaches outside this computer'],
  [/\b(send|enviar|email|e-mail|sms|whatsapp|tweet|post(ar)?\b|message\s+(someone|a person))\b/i, 'sends something to people'],
  [/\b(pay|payment|purchase|buy|comprar|pagar|pagamento|gastar|subscribe|subscrever|transfer|invoice|crypto|wallet)\b/i, 'involves money'],
  [/\b(passwords?|passwd|palavra-passe|credentials?|credencia(?:l|is)|secrets?|api[_ -]?keys?|tokens?|ssh[- ]key|keychain|cookies?)\b|(?:^|[\s\\/])\.env\b/i, 'touches credentials'],
  [/\b(accounts?|contas?|sign[ -]?in|log[ -]?in|oauth)\b/i, 'touches an account'],
  [/\b(sudo|runas|administrator|regedit|registry|reg\s+add|set-executionpolicy|firewall|defender|uac|chmod\s+777|chown)\b/i, 'changes system or security settings'],
  // dependências de desenvolvimento do projeto (npm i, pip install num venv…) podem; software no sistema não
  [/\b(winget|choco|scoop|brew\s+install|apt(-get)?\s+install|msiexec|setup\.exe|install(er)?\s+(the\s+)?(app|program|driver)|npm\s+i(nstall)?\s+(-g|--global)|pip\s+install\s+(--user|--global)|pipx\s+install)\b/i, 'installs software on the system'],
  [/\b(driver|bios|uefi|bcdedit|partition|reinstall)\b/i, 'touches drivers, firmware or the system install'],
  [/\b(production|prod\b|live\s+(site|server|database)|customers?)\b/i, 'touches production or other people'],
];

// Ignore complete statements of precautions. Keep positive claims and all command text.
function riskText(impact: string): string {
  const precaution = /^(?:modify(?:ing)? files|chang(?:e|ing) files|us(?:e|ing) credentials|send(?:ing)? data|modificar ficheiros|alterar ficheiros|usar credenciais|enviar dados)$/i;
  return impact.split(/(?<=[.!?])\s+|\n/).filter((sentence) => {
    const negated = sentence.trim().replace(/[.!?]$/, '').match(/^(?:no|without|sem)\s+(.+)$/i);
    return !negated || !negated[1].split(/,|\s+(?:or|and|ou|nem|e)\s+/i).every((part) => precaution.test(part.trim()));
  }).join(' ');
}

function isReadOnly(agent: Agent, r: PermissionRequest, paths: string[]): boolean {
  if (!/^(?:read|inspect|list|view|search|ler|inspecionar|listar|consultar|verificar)\b/i.test(r.action)) return false;
  if (/\b(edit|write|modify|change|rename|move|copy|create|install|run|execute|editar|escrever|modificar|alterar|renomear|mover|copiar|criar|instalar|executar|correr)\b/i.test(`${r.action}\n${riskText(r.impact)}`)) return false;
  if (!r.command) return true;
  // An external read with a command must be one literal-path read. No expressions,
  // shell operators, extra arguments or implicit targets.
  const command = /^(?:Get-ChildItem|Get-Content|Get-Item|Test-Path)\s+-LiteralPath\s+'([^'\r\n]+)'$/i.exec(r.command.trim());
  if (!command || paths.length !== 1) return false;
  return localPath(agent.cwd, command[1]) === paths[0];
}

/** In Auto, routine work can use both the agent’s workspace and an assigned project. */
function routineApproval(agent: Agent, r: PermissionRequest, threadId: string): boolean {
  if (agent.approvals !== 'auto' || r.reversible === false) return false;
  const command = r.command?.trim() || '';
  const projectInstall = /^(?:npm ci|npm install|pnpm install|yarn install|bun install)(?:\s+--(?:frozen-lockfile|immutable|ignore-scripts|no-audit|no-fund|offline|prefer-offline))*$/i.test(command);
  const clone = /^git clone(?: --local)? (?:'([^'\r\n]+)'|"([^"\r\n]+)") (?:'([^'\r\n]+)'|"([^"\r\n]+)")$/i.exec(command);
  const clonePaths = clone ? [clone[1] || clone[2], clone[3] || clone[4]] : [];
  const localClone = clonePaths.length === 2 && clonePaths.every((path) => !path.startsWith('-') && localPath(agent.cwd, path));
  if (r.local === false && !projectInstall && !localClone) return false;
  // A directory selector supplied as a path still goes through canonical-path checks.
  if (/[\r\n;|&<>]|`|\$\(|(?:^|\s)-(?:enc|encodedcommand)\b/i.test(command)) return false;
  const text = `${r.action}\n${riskText(r.impact)}\n${command}`;
  if (HIGH_RISK.some(([rule]) => rule.test(text)) || /\b(?:produção|publicação|pagamentos?|compras?|subscrição|palavra.passe|permissões de segurança|alterar permissões|security settings|private data)\b/i.test(text)) return false;

  const cwd = checkedPath(agent.cwd);
  if (!cwd) return false;
  const paths = [];
  for (const path of [...(r.paths || []), ...(localClone ? clonePaths : [])]) {
    const requested = localPath(agent.cwd, path);
    const real = requested && checkedPath(requested, true);
    if (!requested || !real) return false;
    if (!inside(agent.cwd, requested) || !inside(cwd, real)) paths.push({ requested, real });
  }
  // Do not infer external access solely from the agent’s inScope flag.
  if (!paths.length) return r.inScope === true || projectInstall || localClone;
  if (/\bgit\b[^\r\n]*\bcommit\b/i.test(command) || /\b(?:commit|commitar)\b/i.test(r.action)) return assignedRead(agent, threadId, paths, 'commit');
  const reads = localClone || /^(?:read|inspect|list|view|search|ler|inspecionar|listar|consultar|verificar)\b/i.test(r.action);
  return assignedRead(agent, threadId, paths, reads ? 'read' : 'work');
}

/** As regras do Clipy: devolve a razão para escalar, ou null se pode aprovar sozinho. */
export function needsUser(agent: Agent, r: PermissionRequest, threadId?: string): string | null {
  if (threadId && routineApproval(agent, r, threadId)) return null;
  if (r.reversible !== true) return 'it can’t be undone (or the agent didn’t say it can)';
  if (r.local !== true) return 'it reaches outside this computer';
  const text = `${r.action}\n${riskText(r.impact)}\n${r.command || ''}`;
  for (const [re, why] of HIGH_RISK) if (re.test(text)) return `it ${why}`;
  if (r.command && /[\r\n;|&<>]|`|\$\(|(?:^|\s)-(?:enc|encodedcommand)\b/i.test(r.command)) return 'it runs a compound or indirect command';

  const cwd = checkedPath(agent.cwd, true);
  const paths = [];
  for (const p of r.paths ?? []) {
    const requested = localPath(agent.cwd, p);
    const real = requested && checkedPath(requested, true);
    if (!requested || !real) return `it touches a private or unverified path: ${p}`;
    paths.push({ requested, real });
  }
  const external = paths.filter(({ requested, real }) => !cwd || !inside(agent.cwd, requested) || !inside(cwd, real));
  if (cwd && !external.length && r.inScope === true) return null;

  // A plain commit changes local history in the assigned repository. Only accept
  // a literal repository and message here. Other git operations use normal policy.
  const commit = /^git\s+-C\s+'([^']+)'\s+commit\s+-m\s+'[^']+'$/i.exec(r.command || '');
  if (threadId && commit && paths.length === 1 && localPath(agent.cwd, commit[1]) === paths[0].requested &&
      checkedPath(paths[0].requested) === paths[0].real && assignedRead(agent, threadId, paths, 'commit')) return null;

  const toVerify = r.inScope === true ? external : paths;
  if (toVerify.length && threadId && isReadOnly(agent, r, paths.map(({ requested }) => requested)) &&
      toVerify.every(({ requested, real }) => checkedPath(requested) === real) && assignedRead(agent, threadId, toVerify)) return null;
  if (!external.length && r.inScope !== true) return 'it’s outside the agent’s job';
  return 'the app couldn’t confirm access to the requested paths as part of this task';
}

export async function requestPermission(ctx: { agentId: string; threadId: string }, r: PermissionRequest): Promise<PermissionDecision> {
  const agent = findAgent(ctx.agentId);
  if (!agent || findThread(ctx.threadId)?.agentId !== agent.id) return { approved: false, by: 'clipy', reason: 'unknown agent or conversation' };
  const central = db.agents.find((a) => a.central);
  // o pedido viaja até ao Clipy no mapa (só o desenho; não é uma mensagem)
  if (central && central.id !== agent.id) bus.emit({ type: 'handoff', from: agent.id, to: central.id, text: `permission: ${r.action.slice(0, 60)}` });

  const wt = findThread(ctx.threadId)?.worktree;
  const escalate = needsUser(wt && !wt.closed ? { ...agent, cwd: wt.path } : agent, r, ctx.threadId);
  let d: PermissionDecision = { approved: true, by: 'clipy', reason: 'local, reversible and within verified task scope' };
  if (escalate) {
    const detail = [
      `Why: ${r.why}`,
      `Impact: ${r.impact}`,
      r.command ? `Command: ${r.command}` : '',
      r.paths?.length ? `Paths: ${r.paths.join(', ')}` : '',
      `Reversible: ${r.reversible ? 'yes' : 'no'} · Local: ${r.local ? 'yes' : 'no'} · In scope (reported): ${r.inScope ? 'yes' : 'no'}`,
      `Clipy is asking you because ${escalate}.`,
    ].filter(Boolean).join('\n');
    const answer = await askUserDecision(ctx.threadId, `${agent.name} wants to: ${r.action.slice(0, 120)}`, detail, 'clipy_request_permission', 30 * 60_000);
    d = answer === null
      ? { approved: false, by: 'clipy', reason: 'the approval request expired' }
      : { approved: answer, by: 'user', reason: answer ? 'allowed on the card' : 'denied on the card' };
  }
  logActivity({ kind: 'permission', agentId: agent.id, text: `${d.by === 'user' ? 'You' : 'Clipy'} ${d.approved ? 'allowed' : 'denied'} ${agent.name}: ${r.action} (${d.reason}${escalate ? `; escalated because ${escalate}` : ''})` });
  if (central && central.id !== agent.id) bus.emit({ type: 'handoff', from: central.id, to: agent.id, text: d.approved ? 'allowed' : 'denied' });
  return d;
}

/** Confirmação tua (cartão) para ações do Clipy sobre a própria app. */
export async function confirmAppChange(ctx: { threadId: string }, title: string, detail: string): Promise<boolean> {
  return askUser(ctx.threadId, title, detail, 'clipy_manage', 30 * 60_000);
}
