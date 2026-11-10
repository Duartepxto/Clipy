import type { ApprovalLevel, Effort, McpServer, ToolCategory } from '../../../shared/types.ts';

/** Eventos normalizados que qualquer engine emite durante uma conversa. */
export type EngineEvent =
  | { t: 'session'; sessionId: string }
  | { t: 'text'; key: string; text: string; done: boolean }
  | { t: 'thinking'; key: string; text: string; done: boolean }
  | { t: 'tool'; toolId: string; name: string; title: string; input?: string; category: ToolCategory; paths?: string[] }
  | { t: 'tool_done'; toolId: string; ok: boolean; output?: string }
  | { t: 'permission'; reqId: string; tool: string; title: string; detail: string }
  | { t: 'usage'; used: number; size: number; costUsd?: number }
  | { t: 'turn_end'; stop: string; costUsd?: number; error?: string }
  | { t: 'error'; message: string; auth?: boolean }
  | { t: 'exit' };

export interface EngineOptions {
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
  answer(reqId: string, decision: 'allow' | 'deny' | 'always'): void;
  close(): void;
  readonly alive: boolean;
}

export function categorize(name: string): ToolCategory {
  const n = name.toLowerCase();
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
    case 'read': return `Leu ${base(s('file_path') || s('path'))}`;
    case 'write': return `Criou ${base(s('file_path') || s('path'))}`;
    case 'edit': case 'multiedit': return `Editou ${base(s('file_path') || s('path'))}`;
    case 'bash': case 'powershell': return s('description') || `Correu \`${(s('command') || '').slice(0, 60)}\``;
    case 'grep': return `Procurou “${s('pattern').slice(0, 40)}”`;
    case 'glob': return `Listou ${s('pattern')}`;
    case 'webfetch': return `Abriu ${s('url').replace(/^https?:\/\//, '').slice(0, 50)}`;
    case 'websearch': return `Pesquisou “${s('query').slice(0, 50)}”`;
    case 'task': case 'agent': return s('description') || 'Lançou um subagente';
    case 'todowrite': return 'Atualizou a lista de tarefas';
    case 'clipy_show': return `Mostrou ${s('title') || base(s('path') || s('url'))}`;
    case 'clipy_status': return `Estado: ${s('label')}`;
    case 'clipy_ask_agent': return `Pediu ajuda a ${s('agent')}`;
    case 'clipy_propose': return 'Propôs uma equipa';
    case 'clipy_list_agents': return 'Viu a equipa';
    default: return n;
  }
}
