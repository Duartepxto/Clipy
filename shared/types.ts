import type { AppOffer } from './apps.ts';
// Tipos partilhados entre o servidor e a app.
// Só sintaxe "apagável" (sem enums) para correr direto no Node 24.

export type EngineId = 'claude' | 'opencode' | 'codex';
export type Shape = 'clip' | 'laptop' | 'braces' | 'lens' | 'globe' | 'book' | 'doc' | 'mail' | 'you';
export type FaceState = 'idle' | 'work' | 'talk' | 'ask' | 'sleep' | 'happy' | 'stalled';
/** ask: pede antes de qualquer ação · edits: edita ficheiros sozinho · auto: faz tudo sozinho */
export type ApprovalLevel = 'ask' | 'edits' | 'auto';
export type Effort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra';

/** Sistemas à volta de um agente (cada um abre o seu painel). */
export type SystemKey =
  | 'profile' | 'engine' | 'memory' | 'skills' | 'voice' | 'usage' | 'threads'
  | 'computer' | 'browser' | 'apps' | 'approvals' | 'routines' | 'shown' | 'activity' | 'history'
  // definições gerais: vivem no Clipy, o agente central
  | 'me' | 'keys' | 'phone' | 'data' | 'about'
  // ferramentas do topo
  | 'files' | 'editor' | 'term' | 'changes';

/** Servidor MCP extra dado a um agente ("Apps"). */
export type McpServer =
  | { name: string; type: 'stdio'; command: string; args: string[]; env?: Record<string, string> }
  | { name: string; type: 'http'; url: string; headers?: Record<string, string> };

export interface Team {
  id: string;
  name: string;
  color: string;
  chiefId: string | null;
  createdAt: number;
}

export interface Agent {
  id: string;
  name: string;
  role: string;
  /** frase curta de personalidade, aparece no retrato */
  tagline: string;
  shape: Shape;
  color: string;
  teamId: string | null;
  /** o agente central (Clipy) — organiza os outros */
  central?: boolean;
  engine: EngineId;
  model: string;
  effort: Effort;
  cwd: string;
  instructions: string;
  approvals: ApprovalLevel;
  voice?: string;
  /** pede-te antes de contactar outros agentes */
  askPeers?: boolean;
  /** ferramentas/comandos que já permitiste "sempre" (revogáveis) */
  alwaysAllow?: string[];
  /** lê as respostas em voz alta */
  speak?: boolean;
  /** pode usar a web (pesquisa e abrir páginas) */
  web?: boolean;
  mcpServers?: McpServer[];
  /** limite de gasto por dia, em dólares (sem valor ou 0: sem limite) */
  dailyBudgetUsd?: number;
  memory: boolean;
  /** false: não usa os MCP, hooks e definições pessoais do Claude Code (arranque mais leve) */
  ownSetup?: boolean;
  /** ferramentas desligadas para este agente */
  offTools?: string[];
  createdAt: number;
  /** posição no mapa definida pelo utilizador (coordenadas do mundo) */
  pos?: { x: number; y: number } | null;
}

export interface Thread {
  /** The user stopped the current turn and kept the queued messages. */
  queuePaused?: boolean;
  id: string;
  agentId: string;
  title: string;
  engineSessionId: string | null;
  /** Que contexto vivo (memória, notas) esta conversa já recebeu, e em que sessão da engine. */
  contextSent?: { hash: string; session: string | null };
  /** This machine starts a fresh engine session with context from a synced transcript. */
  portableContext?: boolean;
  codexContext?: { model: string; used: number; size: number };
  createdAt: number;
  updatedAt: number;
  /** origem: o utilizador, uma rotina ou outro agente */
  origin?: { kind: 'user' } | { kind: 'routine'; routineId: string } | { kind: 'agent'; agentId: string; requestId?: string };
  /** tarefa num ramo próprio: a conversa trabalha nesta worktree Git e não na pasta do agente */
  worktree?: { path: string; branch: string; base: string; into: string; repo: string; projectId: string; closed?: 'merged' | 'discarded' };
  archived?: boolean;
  /** fixada no topo da lista de conversas */
  pinned?: boolean;
  /** tamanho da conversa (caracteres) no último resumo automático para a memória */
  summarizedChars?: number;
}

export type ItemStatus = 'running' | 'ok' | 'error';

export interface AgentReply {
  requestId: string;
  agentId: string;
  brief: string;
  threadId: string;
  result: string;
  status: 'done' | 'failed';
}

export type Item =
  | { id: string; ts: number; kind: 'user'; text: string; from?: string; agentReply?: AgentReply; files?: string[]; /** enviada com o agente a trabalhar; ainda não processada */ queued?: boolean; /** tirada da fila antes de ser enviada */ cancelled?: boolean; /** entrou no trabalho que já estava a correr */ steered?: boolean; /** pergunta à parte, respondida por uma cópia só de leitura */ side?: boolean }
  | { id: string; ts: number; kind: 'text'; text: string; streaming?: boolean; from?: string; side?: boolean }
  | { id: string; ts: number; kind: 'thinking'; text: string; streaming?: boolean }
  | {
      id: string; ts: number; kind: 'tool'; toolId: string; name: string; title: string;
      input?: string; output?: string; status: ItemStatus; category?: ToolCategory; paths?: string[]; /** feito por um subagente deste agente */ sub?: boolean;
    }
  | {
      id: string; ts: number; kind: 'approval'; reqId: string; tool: string; title: string; detail: string;
      status: 'pending' | 'allowed' | 'denied' | 'expired'; always?: boolean;
      /** porque é que o travão do Clipy parou isto (decide-se sempre um a um) */
      risk?: string;
    }
  | { id: string; ts: number; kind: 'question'; reqId: string; title: string; options: string[]; /** explicação de cada opção, pela mesma ordem */ details?: (string | undefined)[]; /** pode escolher várias */ multi?: boolean; status: 'pending' | 'answered' | 'expired'; answer?: string }
  | { id: string; ts: number; kind: 'artifact'; artifactId: string }
  | { id: string; ts: number; kind: 'proposal'; proposalId: string }
  /** um agente pediu uma app: tu preenches as credenciais no cartão e ligas */
  | { id: string; ts: number; kind: 'app'; agentId: string; offer: AppOffer; why?: string; status: 'pending' | 'added' | 'declined'; appName?: string }
  | {
      id: string; ts: number; kind: 'handoff'; toAgentId: string; fromAgentId: string; text: string; threadId?: string;
      /** pedido durável por trás (ver AgentRequest) e o seu estado */
      requestId?: string; result?: string; agentName?: string; status?: 'working' | 'done' | 'failed';
    }
  | { id: string; ts: number; kind: 'notice'; text: string; tone: 'info' | 'error' | 'auth'; /** engine a que falta iniciar sessão */ engine?: EngineId }
  /** ficheiros que o turno mudou na pasta do agente, com o ponto de restauro de antes */
  | { id: string; ts: number; kind: 'checkpoint'; commit: string; files: string[]; count: number; undone?: boolean; redo?: string | null }
  | {
      id: string; ts: number; kind: 'turn'; durationMs: number; costUsd?: number; tokens?: number; stop?: string;
      /** o custo é uma estimativa pelos preços da API (conta por subscrição devolve 0) */
      estimated?: boolean;
      /** tokens e custo por modelo neste turno (inclui subagentes) */
      models?: ModelUsage[];
      /** custo de uma pergunta à parte: o trabalho da conversa não acabou aqui */
      side?: boolean;
    };

/** Uso de um modelo num turno. */
export interface ModelUsage { model: string; input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number; codex?: boolean }

export interface UsageTally { turns: number; tokens: number; costUsd: number }
/** GET /api/usage. `tokens` = input + output + escrita de cache (as leituras de cache não contam). */
export interface CodexWindow { minutes: number | null; usedPercent: number | null; resetsAt: number | null }
export interface UsageReport {
  codexPlan?: { plan: string | null; windows: CodexWindow[] } | null;
  codex: { measuredTurns: number; missingTurns: number; tokens: number; credits: number | null };
  /** início da janela das contas por agente e por modelo (últimos 7 dias) */
  since: number;
  agents: Record<string, UsageTally & { estimated: boolean }>;
  /** por família de modelo: opus, sonnet, haiku… */
  models: Record<string, UsageTally & { input: number; output: number; cacheRead: number; cacheWrite: number }>;
  /** semana de uso atual: começa às 00:00 UTC do dia da 1.ª mensagem e dura 7 dias (null = ainda não começou) */
  week: { start: number | null; resetsAt: number | null; tokens: number; costUsd: number; limit: number; pct: number };
  /** semanas anteriores, mais recente primeiro */
  weeks: { start: number; end: number; tokens: number; costUsd: number }[];
  totals: UsageTally;
  /** o que o Claude Code diz das janelas do plano (5 h, semanal); vazio até ao primeiro turno */
  plan: { type: string; status: string; resetsAt: number | null; updatedAt: number }[];
}

export type ToolCategory = 'read' | 'edit' | 'run' | 'search' | 'web' | 'agent' | 'show' | 'other';

export interface Artifact {
  id: string;
  agentId: string;
  threadId: string;
  title: string;
  note?: string;
  kind: 'file' | 'url' | 'screen';
  path?: string;
  url?: string;
  mime?: string;
  /** o agente pede-te para veres isto agora */
  look?: boolean;
  createdAt: number;
}

export interface ProposedAgent {
  name: string;
  role: string;
  tagline?: string;
  shape: Shape;
  color: string;
  team?: string;
  /** pasta de um projeto do Clipy onde vai trabalhar */
  folder?: string;
  engine?: EngineId;
  model?: string;
  instructions?: string;
  approvals?: ApprovalLevel;
}

export interface Proposal {
  id: string;
  agentId: string;
  threadId: string;
  summary: string;
  teams: { name: string; color: string }[];
  agents: ProposedAgent[];
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
}

/** Um projeto: uma pasta (ou repositório) e os agentes cuja pasta fica dentro dela. */
/** Um programa de fundo de um projeto (servidor de desenvolvimento, watcher…) que o Clipy liga e vigia */
export interface ProjectServer {
  id: string;
  name: string;
  command: string;
  cwd: string;
  port?: number;
  agentId?: string;
  status: 'stopped' | 'starting' | 'running' | 'failed';
  url?: string;
  exitCode?: number;
  startedAt?: number;
  createdAt: number;
}

/** O agente marcou uma hora para voltar a esta conversa sozinho */
export interface Wake { id: string; agentId: string; threadId: string; at: number; note: string; createdAt: number }

/** Uma sessão guardada para os agentes entrarem num site (a palavra-passe nunca sai do servidor) */
export interface SavedLogin { id: string; name: string; url: string; username: string; agents: string[]; createdAt: number; usedAt?: number }

export interface Project {
  id: string;
  name: string;
  path: string;
  notes?: string;
  createdAt: number;
}

/** O que o computador vê sozinho, sem modelo, antes de acordar o agente */
export type RoutineCheck = { kind: 'mail' } | { kind: 'site'; url: string };

export interface Routine {
  id: string;
  agentId: string;
  title: string;
  prompt: string;
  schedule: { kind: 'daily'; time: string; days?: number[] } | { kind: 'interval'; minutes: number } | { kind: 'once'; at: number } | { kind: 'hook'; key: string };
  enabled: boolean;
  /** só aparece em Hoje (e avisa) quando há algo a dizer */
  quiet?: boolean;
  /** leve: corre com o modelo rápido e pouco esforço (mais barato) */
  light?: boolean;
  /** só com `quiet`: verifica primeiro e só chama o agente se houver algo */
  check?: RoutineCheck;
  /** o que a última verificação viu (para saber se mudou) */
  seen?: string;
  /** última verificação sem novidades e quantas já pouparam uma ida ao modelo */
  checkedAt?: number;
  saved?: number;
  lastRunAt: number | null;
  createdAt: number;
}

/** Estado vivo de um agente (não persistido) */
export interface Live {
  state: FaceState;
  /** etiqueta curta no mapa, ex. "testing · 48/118" */
  label: string | null;
  /** última frase dita, aparece como balão no mapa */
  bubble: string | null;
  runningThreads: string[];
  /** o que deixou a correr em segundo plano, por conversa */
  background?: { threadId: string; id: string; title: string; kind: 'command' | 'agent'; startedAt: number }[];
  pending: number;
  context?: { threadId?: string; used: number; size: number; costUsd?: number };
  /** sistema que está a ser usado agora (anima a linha até ao agente) */
  system: SystemKey | null;
}

export interface EngineInfo {
  id: EngineId;
  name: string;
  installed: boolean;
  version: string | null;
  models: { id: string; name: string; desc?: string; efforts?: Effort[]; defaultEffort?: Effort; isDefault?: boolean }[];
  defaultModel: string;
  signInHint: string;
  /** a CLI tem sessão iniciada (null = não dá para saber) */
  signedIn: boolean | null;
  /** versão antiga demais para o Clipy trabalhar bem, e o comando que a atualiza */
  outdated?: { min: string; command: string };
}

/** Um telemóvel emparelhado (a chave nunca sai do servidor). */
export interface PairedDevice {
  kind?: 'desktop';
  id: string;
  name: string;
  createdAt: number;
  lastSeen: number | null;
}

export interface PhoneAccess {
  enabled: boolean;
  port: number;
  urls: { url: string; kind: 'lan' | 'tailscale' | 'private' | 'cloudflare' }[];
  devices: PairedDevice[];
  tunnelError?: string;
}

export interface Profile {
  name: string;
  onboarded: boolean;
  createdAt: number;
}

export type ThemeId = 'brasa' | 'noite' | 'por-do-sol' | 'aurora' | 'oceano';

/** Definições gerais da app (como no Orbit: perfil, geral, aparência…). */
export interface Settings {
  // perfil
  aboutMe: string;
  // geral
  defaultEngine: EngineId;
  defaultEffort: Effort;
  parallelThreads: number;
  autoRetry: boolean;
  archiveAfterDays: number;
  launchAtLogin: boolean;
  /** deixa emparelhar telemóveis (abre uma porta só para eles, com chave por aparelho) */
  phoneAccess: boolean;
  /** os telemóveis emparelhados podem ver o ecrã deste computador */
  phoneScreen: boolean;
  // aparência
  theme: ThemeId;
  font: 'geist' | 'system' | 'mono';
  fontSize: number;
  toolSteps: 'collapsed' | 'expanded' | 'hidden';
  sendKey: 'enter' | 'mod-enter';
  sounds: boolean;
  notifications: boolean;
  reduceMotion: boolean;
  // uso
  /**
   * Limite semanal de tokens para a barra "usado vs limite" (input + output + escrita de cache).
   * O plano Claude não publica o valor: é uma estimativa a afinar.
   */
  weeklyTokenLimit: number;
  /** quando o trabalho de um agente falha, o Clipy é avisado e decide (repetir ou dizer-te o que falta) */
  incidentsToClipy: boolean;
  /** uma mensagem tua a meio do trabalho entra logo ('steer') ou espera pela vez ('queue') */
  midTurn: 'steer' | 'queue';
  /** resume conversas grandes quando ficam paradas, antes de a cache expirar */
  compactIdle: boolean;
  /** de noite, junta notas repetidas na memória dos agentes */
  tidyMemory: boolean;
  sharedMcpServers: McpServer[];
  // ligações: que chaves existem (o valor nunca sai do servidor)
  keys: Record<string, boolean>;
}

export interface Channel {
  id: string;
  name: string;
  memberIds: string[];
  /** quem responde: o Chief/primeiro membro, todos, ou só quem for mencionado */
  rule: 'lead' | 'everyone' | 'mentions';
  leadId: string | null;
  threadId: string;
  createdAt: number;
}

/**
 * Um pedido de trabalho de um agente a outro (clipy_ask_agent). Fica gravado: sobrevive
 * a fechar o Clipy, e a resposta volta sozinha à conversa de quem pediu.
 */
export interface AgentRequest {
  id: string;
  fromAgentId: string;
  fromThreadId: string;
  toAgentId: string;
  toThreadId: string;
  /** o pedido que deu origem a este (cadeia A → B → C), e o primeiro da cadeia */
  parentId: string | null;
  rootId: string;
  depth: number;
  brief: string;
  /** o que conta como feito, dito por quem pediu */
  doneWhen?: string;
  status: 'running' | 'done' | 'failed';
  result?: string;
  /** o que o agente declarou na linha "Done:" da resposta (o contrato de resposta) */
  outcome?: 'yes' | 'partly' | 'no';
  /** o que o servidor viu o agente fazer (não o que ele diz) */
  evidence?: { tools: number; commands: string[]; files: string[] };
  /** a resposta já chegou a quem pediu */
  reported: boolean;
  /** já foi repetido depois de um reinício do Clipy */
  rerun?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ActivityEntry { id: string; ts: number; kind: string; text: string; agentId?: string; prev?: Record<string, unknown>; next?: Record<string, unknown> }

export interface Snapshot {
  profile: Profile;
  teams: Team[];
  agents: Agent[];
  threads: Thread[];
  artifacts: Artifact[];
  proposals: Proposal[];
  routines: Routine[];
  projects: Project[];
  channels: Channel[];
  servers: ProjectServer[];
  wakes: Wake[];
  logins: SavedLogin[];
  settings: Settings;
  live: Record<string, Live>;
  engines: EngineInfo[];
  host: { platform: string; home: string; version: string; /** há um cofre do sistema para guardar palavras-passe */ vault?: boolean };
}

/** Mensagens do servidor para a app (WebSocket) */
export type ServerEvent =
  | { type: 'snapshot'; data: Snapshot }
  | { type: 'agent'; agent: Agent }
  | { type: 'agent:removed'; id: string }
  | { type: 'team'; team: Team }
  | { type: 'team:removed'; id: string }
  | { type: 'thread'; thread: Thread }
  | { type: 'item'; threadId: string; item: Item }
  | { type: 'live'; agentId: string; live: Live }
  | { type: 'artifact'; artifact: Artifact }
  | { type: 'proposal'; proposal: Proposal }
  | { type: 'routine'; routine: Routine }
  | { type: 'routine:removed'; id: string }
  | { type: 'project'; project: Project }
  | { type: 'project:removed'; id: string }
  | { type: 'server'; server: ProjectServer }
  | { type: 'server:removed'; id: string }
  | { type: 'wakes'; wakes: Wake[] }
  | { type: 'logins'; logins: SavedLogin[] }
  | { type: 'alert'; alert: { title: string; body: string; tag?: string; urgent?: boolean; url?: string } }
  | { type: 'profile'; profile: Profile }
  | { type: 'settings'; settings: Settings }
  | { type: 'channel'; channel: Channel }
  | { type: 'channel:removed'; id: string }
  | { type: 'handoff'; from: string; to: string; text?: string }
  | { type: 'engines'; engines: EngineInfo[] }
  | { type: 'phone' }
  | { type: 'plan'; limits: { type: string; status: string; resetsAt: number | null; updatedAt: number }[] };
