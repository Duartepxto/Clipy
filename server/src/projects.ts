// Projetos: uma pasta (ou repositório) com os agentes que trabalham nela.
// Um agente pertence a um projeto quando a pasta dele é a do projeto ou está dentro dela.
// Apagar um projeto só tira a entrada do Clipy: a pasta e os agentes ficam como estão.
import { existsSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import type { Agent, Project } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { checkAgentFolder } from './seed.ts';
import { db, save } from './store.ts';
import { HttpError, id, now, runCli } from './util.ts';

const clean = (p: string) => resolve(p).replace(/[\\/]+$/, '');
export function inProject(project: Pick<Project, 'path'>, folder: string | undefined): boolean {
  if (!folder) return false;
  const rel = relative(clean(project.path), clean(folder));
  return rel === '' || (!!rel && !rel.startsWith('..') && !isAbsolute(rel));
}
export const projectAgents = (p: Project): Agent[] => db.agents.filter((a) => inProject(p, a.cwd));

function checkFolder(path: unknown): string {
  if (typeof path !== 'string' || !isAbsolute(path)) throw new HttpError(400, 'the project folder must be an absolute path');
  if (!existsSync(path) || !statSync(path).isDirectory()) throw new HttpError(400, 'that folder does not exist');
  checkAgentFolder(path);
  return clean(path);
}

export function createProject(b: { name?: unknown; path?: unknown }): Project {
  const path = checkFolder(b.path);
  if (db.projects.some((p) => clean(p.path) === path)) throw new HttpError(409, 'there is already a project for that folder');
  const name = String(b.name || path.split(/[\\/]/).pop() || 'Project').trim().slice(0, 60);
  const p: Project = { id: id('p_'), name, path, createdAt: now() };
  db.projects.push(p);
  save();
  bus.emit({ type: 'project', project: p });
  return p;
}

export function updateProject(p: Project, b: { name?: unknown; notes?: unknown }) {
  if (typeof b.name === 'string' && b.name.trim()) p.name = b.name.trim().slice(0, 60);
  if (typeof b.notes === 'string') p.notes = b.notes.slice(0, 4000);
  save();
  bus.emit({ type: 'project', project: p });
}

export function deleteProject(pid: string) {
  db.projects = db.projects.filter((p) => p.id !== pid);
  save();
  bus.emit({ type: 'project:removed', id: pid });
}

/** Estado Git da pasta: ramo, ficheiros alterados e o último commit. Sem Git: null. */
export async function projectGit(p: Project): Promise<{ branch: string; changed: number; ahead: number; last: string } | null> {
  const st = await runCli('git', ['-C', p.path, 'status', '--porcelain=v1', '-b'], 6000).catch(() => null);
  if (!st || st.code !== 0) return null;
  const lines = st.out.split('\n').filter(Boolean);
  const head = lines[0]?.replace(/^## /, '') || '';
  const branch = head.split('...')[0].replace(/^No commits yet on /, '') || 'HEAD';
  const ahead = Number(/ahead (\d+)/.exec(head)?.[1] || 0);
  const log = await runCli('git', ['-C', p.path, 'log', '-1', '--format=%s · %cr'], 6000).catch(() => null);
  return { branch, changed: lines.length - 1, ahead, last: log?.code === 0 ? log.out.trim() : '' };
}
