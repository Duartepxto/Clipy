import type { ApprovalLevel, Effort, McpServer, ModelUsage, ToolCategory } from '../../../shared/types.ts';

/** Eventos normalizados que qualquer engine emite durante uma conversa. */
export type EngineEvent =
  | { t: 'session'; sessionId: string }
  | { t: 'text'; key: string; text: string; done: boolean }
  | { t: 'thinking'; key: string; text: string; done: boolean }
  | { t: 'tool'; /** passo de um subagente, não do próprio agente */ sub?: boolean; toolId: string; name: string; title: string; input?: string; category: ToolCategory; paths?: string[] }
  | { t: 'tool_done'; toolId: string; ok: boolean; output?: string }
  | { t: 'permission'; reqId: string; tool: string; title: string; detail: string; input?: Record<string, unknown>; /** o que é de facto, quando `tool` é só um nome bonito */ kind?: string }
  /** uma mensagem entregue a meio que já não entrou no turno: tem de ir para a fila */
  | { t: 'missed'; text: string; files: string[] }
  /** perguntas com opções feitas pela ferramenta da própria engine */
  | { t: 'question'; reqId: string; questions: EngineQuestion[] }
  /** o que ficou a correr em segundo plano (lista completa) */
  | { t: 'background'; tasks: BackgroundTask[] }
  /** a engine recomeçou sozinha, sem mensagem nossa */
  | { t: 'turn_start' }
  | { t: 'tools'; names: string[] }
  | { t: 'compacted'; from: number; to: number }
  | { t: 'usage'; model?: string; used: number; size: number; costUsd?: number; /** quanto tempo a cache do fornecedor guarda esta conversa */ cacheMs?: number }
  | { t: 'turn_end'; stop: string; countedTokens?: number | null; costUsd?: number; estimated?: boolean; models?: ModelUsage[]; error?: string }
  | { t: 'error'; message: string; auth?: boolean }
  /** estado do limite do plano (Claude: janela de 5 h, semanal…) */
  | { t: 'rate_limit'; type: string; status: string; resetsAt?: number }
  | { t: 'exit' };

export interface EngineQuestion { question: string; multi: boolean; options: { label: string; detail?: string }[] }
export interface BackgroundTask { id: string; title: string; kind: 'command' | 'agent'; startedAt: number }

/** A partir daqui o Claude Code trata comandos longos e ferramentas como o Clipy espera. */
export const MIN_CLAUDE = '2.1.284';
export function atLeast(version: string, min: string): boolean {
  const a = version.split('.').map(Number), b = min.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return true;
}

export interface EngineOptions {
  /** versão da CLI instalada, se for conhecida */
  version?: string | null;
  /** cópia só de leitura da conversa, para responder enquanto o agente trabalha */
  side?: boolean;
  /** false: arranca sem os MCP, hooks e definições pessoais do Claude Code */
  ownSetup?: boolean;
  /** ferramentas desligadas para este agente */
  offTools?: string[];
  cwd: string;
  model: string;
  effort: Effort;
  approvals: ApprovalLevel;
  systemPrompt: string;
  /** sessão anterior da engine para retomar, se houver */
  resume: string | null;
  /** URL + token do servidor MCP do Clipy para esta conversa */
  mcp: { url: string; token: string };
  /** servidores MCP extra do agente ("Apps") */
  mcpServers: McpServer[];
  /** se pode usar a web */
  web: boolean;
  /** chaves de API guardadas nas definições (variáveis de ambiente) */
  env: Record<string, string>;
  emit: (e: EngineEvent) => void;
}

export interface EngineSession {
  send(text: string, files?: string[]): void;
  interrupt(): void;
  answer(reqId: string, decision: 'allow' | 'deny' | 'always', why?: string): void;
  /** respostas às perguntas da engine (null: ninguém respondeu) */
  reply?(reqId: string, answers: Record<string, string> | null): void;
  /** entrega a mensagem no turno que está a correr; false se não der */
  steer?(text: string, files?: string[]): boolean;
  /** pára os comandos e subagentes que ficaram em segundo plano */
  stopBackground?(): void;
  /** resume a conversa (só com ela parada); false se não der */
  compact?(): boolean;
  close(): void;
  readonly alive: boolean;
}

export function categorize(name: string): ToolCategory {
  const n = name.toLowerCase();
  if (n.includes('agent_browser_') || n.includes('clipy_browser')) return 'web';
  if (n.startsWith('mcp__clipy__clipy_show') || n === 'clipy_show') return 'show';
  if (n.includes('clipy_ask_agent') || n === 'task' || n === 'agent') return 'agent';
  if (/^(read|view|notebookread|ls|list)/.test(n) || n === 'read') return 'read';
  if (/(edit|write|patch|notebookedit|multiedit)/.test(n)) return 'edit';
  if (/(bash|powershell|shell|exec|run|terminal|command)/.test(n)) return 'run';
  if (/(grep|glob|search|find)/.test(n) && !n.includes('web')) return 'search';
  if (/(web|fetch|browser|url)/.test(n)) return 'web';
  return 'other';
}

/** Título humano curto para uma chamada de ferramenta. */
export function toolTitle(name: string, input: Record<string, unknown> | undefined): string {
  const i = input || {};
  const s = (k: string) => (typeof i[k] === 'string' ? (i[k] as string) : '');
  const base = (p: string) => p.split(/[\\/]/).pop() || p;
  const n = name.replace(/^mcp__clipy__/, '');
  switch (n.toLowerCase()) {
    case 'read': return `Read ${base(s('file_path') || s('path'))}`;
    case 'write': return `Created ${base(s('file_path') || s('path'))}`;
    case 'edit': case 'multiedit': return `Edited ${base(s('file_path') || s('path'))}`;
    case 'bash': case 'powershell': return s('description') || `Ran \`${(s('command') || '').slice(0, 60)}\``;
    case 'grep': return `Searched “${s('pattern').slice(0, 40)}”`;
    case 'glob': return `Listed ${s('pattern')}`;
    case 'webfetch': return `Opened ${s('url').replace(/^https?:\/\//, '').slice(0, 50)}`;
    case 'websearch': return `Searched the web for “${s('query').slice(0, 50)}”`;
    case 'task': case 'agent': return s('description') || 'Launched a subagent';
    case 'todowrite': return 'Updated the to-do list';
    case 'clipy_show': return `Showed ${s('title') || base(s('path') || s('url'))}`;
    case 'clipy_status': return `Status: ${s('label')}`;
    case 'clipy_ask_agent': return `Asked ${s('agent')}`;
    case 'clipy_propose': return 'Proposed a team';
    case 'clipy_list_agents': return 'Looked at the team';
    case 'clipy_ask_user': return `Asked you: ${s('question').slice(0, 60)}`;
    case 'clipy_request_permission': return `Asked permission: ${s('action').slice(0, 60)}`;
    case 'clipy_app_state': return 'Looked at the app setup';
    case 'clipy_update_agent': return `Changed ${s('agent')}`;
    case 'clipy_delete_agent': return `Asked to delete ${s('agent')}`;
    case 'clipy_update_settings': return 'Changed settings';
    case 'clipy_manage_team': return `${s('action') || 'Changed'} team ${s('team') || s('name')}`.trim();
    case 'clipy_manage_routine': return `${s('action') || 'Changed'} routine ${s('title') || s('routine')}`.trim();
    case 'clipy_search_history': return `Searched past conversations for “${s('query').slice(0, 40)}”`;
    case 'clipy_read_thread': return 'Read a past conversation';
    default: return n;
  }
}
