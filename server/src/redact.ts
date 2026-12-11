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
  return event;
}
