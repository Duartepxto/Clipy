// Ferramentas do Clipy (agente central) para gerir a própria app: ver o estado,
// mudar agentes e definições, equipas e rotinas, apagar agentes.
//
// Mudanças simples (nome, cor, modelo, tema…) aplicam-se logo e ficam no registo
// com "desfazer". O que aumenta poderes, apaga ou corre sozinho pede-te primeiro
// pelo cartão de aprovação.
import type { Agent, Routine, Settings, Shape } from '../../shared/types.ts';
import { AGENT_KEYS, applyAgentPatch, createRoutine, createTeam, deleteAgent, deleteRoutine, deleteTeam, patchSettings, pick, updateRoutine, updateTeam } from './actions.ts';
import { confirmAppChange } from './babyseat.ts';
import type { Tool } from './mcp.ts';
import { runRoutine } from './routines.ts';
import { db, DEFAULT_SETTINGS, findAgent } from './store.ts';

const SHAPES: Shape[] = ['clip', 'laptop', 'braces', 'lens', 'globe', 'book', 'doc', 'mail'];

/** Campos de agente que só mudam com o teu OK (dão mais poder ou mudam onde o agente trabalha). */
const SENSITIVE_AGENT = new Set<keyof Agent>(['approvals', 'alwaysAllow', 'cwd', 'mcpServers', 'web', 'askPeers', 'engine']);
/** Definições que só mudam com o teu OK. */
const SENSITIVE_SETTINGS = new Set<string>(['phoneScreen', 'autoRetry', 'parallelThreads', 'launchAtLogin']);

function agentByName(name: unknown): Agent {
  const n = String(name || '').trim().toLowerCase();
  const a = db.agents.find((x) => x.name.toLowerCase() === n || x.id === name);
  if (!a) throw new Error(`There is no agent called ${name}. Use clipy_app_state to see them.`);
  return a;
}
const teamName = (id: string | null) => (id ? db.teams.find((t) => t.id === id)?.name || null : null);
const describe = (o: Record<string, unknown>) => Object.entries(o).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`).join('\n');

/** Valida e normaliza alterações a um agente vindas do modelo. */
function cleanAgentChanges(raw: Record<string, unknown>, engine: Agent['engine']): Partial<Agent> {
  const p = pick<Agent>(raw, AGENT_KEYS.filter((k) => k !== 'pos' && k !== 'teamId'));
  if (raw.team !== undefined) {
    const t = raw.team === null || raw.team === '' ? null : db.teams.find((x) => x.name.toLowerCase() === String(raw.team).toLowerCase());
    if (raw.team && !t) throw new Error(`There is no team called ${raw.team}.`);
    p.teamId = t ? t.id : null;
  }
  if (p.shape && !SHAPES.includes(p.shape)) throw new Error(`Shape must be one of ${SHAPES.join(', ')}.`);
  if (p.color && !/^#[0-9a-f]{6}$/i.test(p.color)) throw new Error('Colour must be #rrggbb.');
  if (p.approvals && !['ask', 'edits', 'auto'].includes(p.approvals)) throw new Error('approvals must be ask, edits or auto.');
  const efforts = (p.engine || engine) === 'codex' ? ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] : ['low', 'medium', 'high', 'max'];
  if (p.effort && !efforts.includes(p.effort)) throw new Error('Supported effort values: ' + efforts.join(', '));
  if (p.engine && !['claude', 'opencode', 'codex'].includes(p.engine)) throw new Error('engine must be claude, opencode or codex.');
  for (const k of ['name', 'role', 'tagline', 'instructions', 'model'] as const) if (p[k] !== undefined) (p as Record<string, unknown>)[k] = String(p[k]).slice(0, k === 'instructions' ? 8000 : 80);
  return p;
}

export const manageTools: Tool[] = [
  {
    name: 'clipy_app_state',
    centralOnly: true,
    description: 'See how the Clipy app is set up right now: every agent with its settings, the teams, the general settings and the routines. Use it before changing anything.',
    inputSchema: { type: 'object', properties: {} },
    run() {
      const agents = db.agents.map((a) => ({
        name: a.name, role: a.role, team: teamName(a.teamId), central: !!a.central, engine: a.engine, model: a.model, effort: a.effort,
        approvals: a.approvals, web: a.web !== false, memory: a.memory !== false, askPeers: !!a.askPeers, speak: !!a.speak, folder: a.cwd,
        apps: (a.mcpServers || []).map((m) => m.name), alwaysAllowed: a.alwaysAllow || [], shape: a.shape, color: a.color,
      }));
      const teams = db.teams.map((t) => ({ name: t.name, color: t.color, chief: db.agents.find((a) => a.id === t.chiefId)?.name || null }));
      const routines = db.routines.map((r) => ({ id: r.id, agent: findAgent(r.agentId)?.name, title: r.title, enabled: r.enabled, schedule: r.schedule, prompt: r.prompt.slice(0, 200) }));
      const { aboutMe, ...settings } = db.settings;
      return JSON.stringify({ agents, teams, routines, settings: { ...settings, aboutMe: aboutMe ? `${aboutMe.slice(0, 200)}…` : '' }, settingKeys: Object.keys(DEFAULT_SETTINGS) }, null, 1);
    },
  },
  {
    name: 'clipy_update_agent',
    centralOnly: true,
    description: [
      'Change an agent’s settings. changes can have: name, role, tagline, shape (clip laptop braces lens globe book doc mail), color (#rrggbb), team (team name, or "" for none),',
      'engine (claude|opencode|codex), model, effort (Codex uses the model catalog; other engines use low|medium|high|max), instructions, approvals (ask|edits|auto), web, memory, askPeers, speak, voice, cwd, mcpServers, alwaysAllow.',
      'Approvals, alwaysAllow, folder, apps, web, askPeers and engine ask the user on a card first; the rest applies at once and can be undone in the agent’s history.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: { agent: { type: 'string', description: 'Agent name' }, changes: { type: 'object', description: 'Fields to change' }, reason: { type: 'string', description: 'One sentence for the user' } },
      required: ['agent', 'changes'],
    },
    async run(a, ctx) {
      const agent = agentByName(a.agent);
      const changes = cleanAgentChanges(a.changes || {}, agent.engine);
      if (!Object.keys(changes).length) throw new Error('No valid changes.');
      const sensitive = Object.keys(changes).filter((k) => SENSITIVE_AGENT.has(k as keyof Agent));
      if (sensitive.length && !(await confirmAppChange(ctx, `Clipy wants to change ${agent.name}: ${sensitive.join(', ')}`, `${a.reason ? `Why: ${a.reason}\n` : ''}${describe(changes as Record<string, unknown>)}`))) {
        return `The user declined changing ${sensitive.join(', ')} on ${agent.name}. Nothing was changed.`;
      }
      const keys = applyAgentPatch(agent, changes, 'Changed', 'Clipy');
      return keys.length ? `Changed ${agent.name}: ${keys.join(', ')}.` : `${agent.name} already had those settings.`;
    },
  },
  {
    name: 'clipy_delete_agent',
    centralOnly: true,
    description: 'Delete an agent (not Clipy). Always asks the user on a card first. The agent’s folder and files stay on disk; its routines are removed.',
    inputSchema: { type: 'object', properties: { agent: { type: 'string' }, reason: { type: 'string' } }, required: ['agent'] },
    async run(a, ctx) {
      const agent = agentByName(a.agent);
      if (agent.central) throw new Error('Clipy can’t be deleted.');
      const routines = db.routines.filter((r) => r.agentId === agent.id).length;
      const ok = await confirmAppChange(ctx, `Clipy wants to delete ${agent.name}`, `${a.reason ? `Why: ${a.reason}\n` : ''}${agent.name} (${agent.role}) leaves the map${routines ? ` and its ${routines} routine(s) are removed` : ''}. Its folder stays: ${agent.cwd}`);
      if (!ok) return `The user kept ${agent.name}.`;
      deleteAgent(agent, 'Clipy');
      return `Deleted ${agent.name}. Its folder is still at ${agent.cwd}.`;
    },
  },
  {
    name: 'clipy_update_settings',
    centralOnly: true,
    description: [
      'Change the app’s general settings. changes is an object with any of: aboutMe, defaultEngine, defaultEffort, parallelThreads (1-12), autoRetry, archiveAfterDays,',
      'launchAtLogin, phoneScreen, theme (brasa|noite|por-do-sol|aurora|oceano), font (geist|system|mono), fontSize (12-18), toolSteps (collapsed|expanded|hidden),',
      'sendKey (enter|mod-enter), sounds, notifications, reduceMotion, weeklyTokenLimit. Phone access and API keys can only be changed by the user in Settings.',
      'phoneScreen, autoRetry, parallelThreads and launchAtLogin ask the user on a card first.',
    ].join(' '),
    inputSchema: { type: 'object', properties: { changes: { type: 'object' }, reason: { type: 'string' } }, required: ['changes'] },
    async run(a, ctx) {
      const raw = (a.changes || {}) as Record<string, unknown>;
      const valid = Object.fromEntries(Object.entries(raw).filter(([k, v]) => k in DEFAULT_SETTINGS && k !== 'phoneAccess' && typeof v === typeof (DEFAULT_SETTINGS as Record<string, unknown>)[k]));
      const bad = Object.keys(raw).filter((k) => !(k in valid));
      if (!Object.keys(valid).length) throw new Error(`No valid settings${bad.length ? ` (ignored: ${bad.join(', ')})` : ''}.`);
      const sensitive = Object.keys(valid).filter((k) => SENSITIVE_SETTINGS.has(k));
      if (sensitive.length && !(await confirmAppChange(ctx, `Clipy wants to change settings: ${sensitive.join(', ')}`, `${a.reason ? `Why: ${a.reason}\n` : ''}${describe(valid)}`))) {
        return 'The user declined. No settings were changed.';
      }
      const changed = patchSettings(valid as Partial<Settings>, 'Clipy');
      return `${changed.length ? `Changed: ${changed.join(', ')}.` : 'Nothing changed (same values).'}${bad.length ? ` Ignored unknown or invalid: ${bad.join(', ')}.` : ''}`;
    },
  },
  {
    name: 'clipy_manage_team',
    centralOnly: true,
    description: 'Create, change or delete a team. action: create (name, color) · update (team, name?, color?, chief?) · delete (team; asks the user first; its agents stay, without a team).',
    inputSchema: {
      type: 'object',
      properties: { action: { type: 'string', enum: ['create', 'update', 'delete'] }, team: { type: 'string' }, name: { type: 'string' }, color: { type: 'string' }, chief: { type: 'string', description: 'Agent name' } },
      required: ['action'],
    },
    async run(a, ctx) {
      if (a.action === 'create') return `Created team ${createTeam(String(a.name || a.team || 'Team'), String(a.color || '')).name}.`;
      const t = db.teams.find((x) => x.name.toLowerCase() === String(a.team || '').toLowerCase());
      if (!t) throw new Error(`There is no team called ${a.team}.`);
      if (a.action === 'delete') {
        const n = db.agents.filter((x) => x.teamId === t.id).length;
        if (!(await confirmAppChange(ctx, `Clipy wants to delete the ${t.name} team`, `${n} agent(s) stay on the map without a team.`))) return `The user kept ${t.name}.`;
        deleteTeam(t.id);
        return `Deleted the ${t.name} team.`;
      }
      const patch: Record<string, unknown> = {};
      if (a.name) patch.name = String(a.name).slice(0, 24);
      if (a.color && /^#[0-9a-f]{6}$/i.test(a.color)) patch.color = a.color;
      if (a.chief) patch.chiefId = agentByName(a.chief).id;
      updateTeam(t, patch);
      return `Updated ${t.name}.`;
    },
  },
  {
    name: 'clipy_manage_routine',
    centralOnly: true,
    description: [
      'Create, change, run or delete a routine (scheduled work an agent does on its own).',
      'schedule: {kind:"daily", time:"09:00", days?:[0-6]} · {kind:"interval", minutes} · {kind:"once", at: epoch ms}.',
      'Creating, deleting, turning on or changing what or when a routine runs asks the user on a card first, because routines run without anyone watching.',
      'Keep routines cheap: light:true runs a fast small model at low effort (checks, digests, watching an inbox or a site); quiet:true hides runs with nothing to report.',
      'With quiet:true add check when it fits, so the model is only called when something changed: {kind:"mail"} (new email in the inbox of the agent’s Email app) or {kind:"site", url} (a site is down or its status or title changed). Leave it out for any other work, because the routine would be skipped.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'update', 'delete', 'run'] }, agent: { type: 'string' }, routine: { type: 'string', description: 'Routine id or title' },
        title: { type: 'string' }, prompt: { type: 'string' }, schedule: { type: 'object' }, enabled: { type: 'boolean' }, light: { type: 'boolean' }, quiet: { type: 'boolean' }, check: { type: 'object' },
      },
      required: ['action'],
    },
    async run(a, ctx) {
      if (a.action === 'create') {
        const agent = agentByName(a.agent);
        const draft = { agentId: agent.id, title: a.title, prompt: a.prompt, schedule: a.schedule, enabled: a.enabled, light: a.light === true, quiet: a.quiet === true, check: a.check };
        if (!(await confirmAppChange(ctx, `Clipy wants ${agent.name} to run a routine: ${a.title || 'Routine'}`, describe({ prompt: a.prompt || '', schedule: a.schedule || 'daily 09:00', ...(a.check ? { check: a.check } : {}), approvals: agent.approvals })))) return 'The user declined the routine.';
        const r = createRoutine(draft);
        return `Created routine ${r.title} (${r.id}) for ${agent.name}.`;
      }
      const r: Routine | undefined = db.routines.find((x) => x.id === a.routine || x.title.toLowerCase() === String(a.routine || '').toLowerCase());
      if (!r) throw new Error(`There is no routine ${a.routine}.`);
      if (a.action === 'run') { runRoutine(r); return `Started ${r.title}.`; }
      if (a.action === 'delete') {
        if (!(await confirmAppChange(ctx, `Clipy wants to delete the routine ${r.title}`, describe({ agent: findAgent(r.agentId)?.name || '?', schedule: r.schedule })))) return `The user kept ${r.title}.`;
        deleteRoutine(r.id);
        return `Deleted ${r.title}.`;
      }
      // Mudar o trabalho, o horário ou voltar a ligar uma rotina é uma nova autorização:
      // o que foi aprovado antes não cobre o que ela passa a fazer sozinha. Renomear ou desligar não pergunta.
      const newPrompt = typeof a.prompt === 'string' && a.prompt.trim() !== r.prompt.trim();
      const newSchedule = a.schedule !== undefined && JSON.stringify(a.schedule) !== JSON.stringify(r.schedule);
      const turnsOn = a.enabled === true && !r.enabled;
      const newCheck = a.check !== undefined && JSON.stringify(a.check) !== JSON.stringify(r.check);
      if (newPrompt || newSchedule || newCheck || turnsOn) {
        const agent = findAgent(r.agentId);
        const what = turnsOn && !newPrompt && !newSchedule && !newCheck ? 'turn on' : 'change';
        if (!(await confirmAppChange(ctx, `Clipy wants to ${what} the routine ${r.title}`, describe({ agent: agent?.name || '?', prompt: newPrompt ? a.prompt : r.prompt, schedule: newSchedule ? a.schedule : r.schedule, ...(newCheck || r.check ? { check: newCheck ? a.check : r.check } : {}), approvals: agent?.approvals || '?' })))) return `The user kept ${r.title} as it was.`;
      }
      updateRoutine(r, { title: a.title, prompt: a.prompt, schedule: a.schedule, enabled: a.enabled, light: a.light, quiet: a.quiet, check: a.check });
      return `Updated ${r.title}.`;
    },
  },
];
