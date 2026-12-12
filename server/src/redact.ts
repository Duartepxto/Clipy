// O que sai do computador para outro dispositivo (telemóvel ou outro PC ligado).
// Um só sítio decide o que é privado, para o snapshot, os eventos e as respostas.
import type { Agent, ServerEvent } from '../../shared/types.ts';

/** Agente sem ligações MCP (podem ter chaves em env/headers) nem permissões "sempre". */
export function remoteAgent(agent: Agent): Agent {
  return { ...agent, mcpServers: undefined, alwaysAllow: undefined };
}

/** Para o telemóvel: também sem caminhos do computador nem instruções privadas. */
export function phoneAgent(agent: Agent): Agent {
  return { ...remoteAgent(agent), cwd: '', instructions: '' };
}

/** Aplica `clean` a cada agente de um evento; devolve o evento intacto se não tiver agentes. */
export function redactEvent(event: ServerEvent, clean: (a: Agent) => Agent): ServerEvent {
  if (event.type === 'agent') return { ...event, agent: clean(event.agent) };
  if (event.type === 'thread' && event.thread.worktree) { const { worktree, ...thread } = event.thread; return { ...event, thread: { ...thread, worktree: { ...worktree, path: '', repo: '' } } }; }
  return event;
}

// ── Cópias de segurança ──────────────────────────────────────────────────

/** Formatos comuns de chaves (OpenAI/Anthropic, GitHub, Slack, AWS, Google, JWT, Bearer). */
const KEY_PATTERNS = [
  /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{40,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bgsk_[A-Za-z0-9]{40,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /\b(Bearer\s+)[A-Za-z0-9._~+/-]{20,}=*/gi,
];

/** Troca por "[removed]" tudo o que tem forma de chave. Não é garantia: só apanha formatos conhecidos. */
export function redactSecrets(text: string): string {
  let out = text;
  for (const re of KEY_PATTERNS) out = out.replace(re, (_m, bearer?: string) => `${typeof bearer === 'string' ? bearer : ''}[removed]`);
  return out;
}

type Mcp = { env?: Record<string, string>; headers?: Record<string, string> };
const blankValues = (o?: Record<string, string>) => o && Object.fromEntries(Object.keys(o).map((k) => [k, '[removed]']));
function blankMcp<T extends Mcp>(list?: T[]): T[] | undefined {
  return list?.map((m) => ({ ...m, ...(m.env ? { env: blankValues(m.env) } : {}), ...(m.headers ? { headers: blankValues(m.headers) } : {}) }));
}

/**
 * O estado tal como vai para um ficheiro de backup: sem valores de env/headers MCP,
 * sem dispositivos emparelhados (nem os hashes das chaves) e com chaves conhecidas apagadas do texto.
 */
export function backupState<S extends { agents: Agent[]; devices: unknown[]; settings: { sharedMcpServers: Mcp[] } }>(state: S): S {
  const copy = {
    ...state,
    agents: state.agents.map((a) => ({ ...a, mcpServers: blankMcp(a.mcpServers) })),
    devices: [],
    settings: { ...state.settings, sharedMcpServers: blankMcp(state.settings.sharedMcpServers) || [] },
  };
  return JSON.parse(redactSecrets(JSON.stringify(copy)));
}
