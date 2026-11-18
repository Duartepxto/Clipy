import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Agent, EngineId, Team } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { ensureMemory } from './memory.ts';
import { db, save } from './store.ts';
import { id, now } from './util.ts';

export const WORKSPACE = process.env.CLIPY_WORKSPACE || join(homedir(), 'Clipy');

export function agentFolder(name: string): string {
  const dir = join(WORKSPACE, name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'agent');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function newAgent(p: Partial<Agent> & { name: string }, engine: EngineId = 'claude'): Agent {
  const a: Agent = {
    id: id('ag_'), name: p.name, role: p.role || 'Agente', tagline: p.tagline || '', shape: p.shape || 'laptop',
    color: p.color || '#7cf0c8', teamId: p.teamId ?? null, central: p.central, engine: p.engine || engine,
    model: p.model || 'default', effort: p.effort || 'medium', cwd: p.cwd || agentFolder(p.name),
    instructions: p.instructions || '', approvals: p.approvals || 'ask', memory: p.memory ?? true, createdAt: now(), pos: null,
  };
  db.agents.push(a);
  if (a.memory) ensureMemory(a);
  bus.emit({ type: 'agent', agent: a });
  return a;
}

export function newTeam(name: string, color: string): Team {
  const t: Team = { id: id('tm_'), name, color, chiefId: null, createdAt: now() };
  db.teams.push(t);
  bus.emit({ type: 'team', team: t });
  return t;
}

/** O Clipy (agente central) existe sempre. */
export function ensureCentral(engine: EngineId = 'claude') {
  if (db.agents.some((a) => a.central)) return;
  newAgent({
    name: 'Clipy', role: 'Your central agent', tagline: 'I organise the team and help when something goes wrong.',
    shape: 'clip', color: '#e6e8eb', central: true, cwd: agentFolder('Clipy'), approvals: 'ask',
  }, engine);
  save();
}

/** Equipa inicial proposta no onboarding. */
export function seedStarter(engine: EngineId) {
  const eng = newTeam('Engineering', '#ff8a5c');
  const res = newTeam('Research', '#7db4ff');
  const per = newTeam('Personal', '#c6e86b');
  const max = newAgent({ name: 'Max', role: 'Engineer', tagline: 'Direct. Hates red builds.', shape: 'laptop', color: '#ff8a5c', teamId: eng.id, approvals: 'edits' }, engine);
  newAgent({ name: 'Iris', role: 'Testing and review', tagline: 'Finds the bug before you do.', shape: 'braces', color: '#ff8a94', teamId: eng.id }, engine);
  const nova = newAgent({ name: 'Nova', role: 'Researcher', tagline: 'Curious, always cites sources.', shape: 'lens', color: '#7db4ff', teamId: res.id }, engine);
  newAgent({ name: 'Memo', role: 'Notes and summaries', tagline: 'Turns chaos into lists.', shape: 'doc', color: '#7cf0c8', teamId: res.id }, engine);
  const mila = newAgent({ name: 'Mila', role: 'Personal assistant', tagline: 'Handles the day to day.', shape: 'mail', color: '#c6e86b', teamId: per.id }, engine);
  eng.chiefId = max.id; res.chiefId = nova.id; per.chiefId = mila.id;
  for (const t of [eng, res, per]) bus.emit({ type: 'team', team: t });
  save();
}
