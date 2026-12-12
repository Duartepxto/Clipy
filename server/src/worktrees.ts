// Uma tarefa num ramo próprio: cada conversa pode trabalhar numa "worktree" Git (uma pasta e um
// ramo só dela), para dois agentes nunca mexerem nos mesmos ficheiros ao mesmo tempo.
// No fim: rever o diff, juntar ao ramo do projeto, ou descartar. Juntar nunca força nada:
// se houver conflito, aborta e diz quais ficheiros.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Project, Thread } from '../../shared/types.ts';
import { bus } from './bus.ts';
import { HOME, db, findThread, save } from './store.ts';
import { HttpError, id } from './util.ts';

export type Worktree = NonNullable<Thread['worktree']>;

/** Corre git sem shell (os caminhos podem ter espaços) e devolve o stdout. */
export function git(args: string[], cwd?: string, timeout = 30_000): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise((resolve) => {
    execFile('git', ['-c', 'core.quotepath=false', ...args], {
      cwd, timeout, maxBuffer: 32 * 1024 * 1024, windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    }, (e, out, err) => resolve({ ok: !e, out: String(out), err: String(err || e?.message || '') }));
  });
}

/** Quem assina os commits: a identidade do utilizador; sem ela, "Clipy". */
async function identity(repo: string): Promise<string[]> {
  const name = await git(['-C', repo, 'config', 'user.name']);
  const mail = await git(['-C', repo, 'config', 'user.email']);
  return [...(name.out.trim() ? [] : ['-c', 'user.name=Clipy']), ...(mail.out.trim() ? [] : ['-c', 'user.email=clipy@localhost'])];
}

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'task';

/** Cria a pasta e o ramo da tarefa a partir do commit atual do projeto. */
export async function createWorktree(project: Project, title: string): Promise<Worktree> {
  const top = await git(['-C', project.path, 'rev-parse', '--show-toplevel']);
  if (!top.ok) throw new HttpError(400, 'This project is not a Git repository, so it cannot use a separate branch.');
  const repo = top.out.trim();
  const head = await git(['-C', repo, 'rev-parse', 'HEAD']);
  if (!head.ok) throw new HttpError(400, 'The repository has no commits yet. Make a first commit, then try again.');
  const into = (await git(['-C', repo, 'branch', '--show-current'])).out.trim() || 'HEAD';
  const key = id().slice(-6).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  const branch = `clipy/${slug(title)}-${key}`;
  const dir = join(HOME, 'worktrees');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${slug(project.name)}-${key}`);
  const add = await git(['-C', repo, 'worktree', 'add', '-b', branch, path, head.out.trim()]);
  if (!add.ok) throw new HttpError(500, `Could not create the branch: ${add.err.trim().split('\n').pop()}`);
  return { path, branch, base: head.out.trim(), into, repo, projectId: project.id };
}

export interface WorktreeStatus { files: { path: string; status: string }[]; commits: number; exists: boolean }

/** O que mudou na tarefa desde o ponto de partida (commits e alterações por gravar). */
export async function worktreeStatus(wt: Worktree): Promise<WorktreeStatus> {
  if (!existsSync(wt.path)) return { files: [], commits: 0, exists: false };
  await git(['-C', wt.path, 'add', '-A', '-N']); // ficheiros novos também entram no diff
  const names = await git(['-C', wt.path, 'diff', '--name-status', wt.base]);
  const files = names.out.split('\n').filter(Boolean).map((l) => { const [status, ...p] = l.split('\t'); return { status: status[0], path: p[p.length - 1] }; });
  const count = await git(['-C', wt.path, 'rev-list', '--count', `${wt.base}..HEAD`]);
  return { files, commits: Number(count.out.trim()) || 0, exists: true };
}

/** O diff completo (limitado), para rever. */
export async function worktreeDiff(wt: Worktree, max = 400_000): Promise<string> {
  if (!existsSync(wt.path)) return '';
  await git(['-C', wt.path, 'add', '-A', '-N']);
  const d = await git(['-C', wt.path, 'diff', wt.base]);
  return d.out.length > max ? d.out.slice(0, max) + '\n… (diff cut here)' : d.out;
}

/** Grava o que ficou por gravar e junta o ramo ao ramo do projeto. Em conflito, aborta. */
export async function mergeWorktree(wt: Worktree, message: string): Promise<{ merged: boolean; conflicts?: string[] }> {
  const who = await identity(wt.repo);
  if (existsSync(wt.path)) {
    await git(['-C', wt.path, 'add', '-A']);
    const dirty = await git(['-C', wt.path, 'diff', '--cached', '--quiet']);
    if (!dirty.ok) {
      const c = await git([...who, '-C', wt.path, 'commit', '-m', message]);
      if (!c.ok) throw new HttpError(500, `Could not save the changes: ${c.err.trim().split('\n').pop()}`);
    }
  }
  const cur = (await git(['-C', wt.repo, 'branch', '--show-current'])).out.trim() || 'HEAD';
  if (wt.into !== 'HEAD' && cur !== wt.into) throw new HttpError(409, `The project is on “${cur}” now, not “${wt.into}”. Switch back to ${wt.into} to merge.`);
  const m = await git([...who, '-C', wt.repo, 'merge', '--no-ff', '-m', `Merge ${wt.branch}: ${message}`, wt.branch]);
  if (!m.ok) {
    const conflicts = (await git(['-C', wt.repo, 'diff', '--name-only', '--diff-filter=U'])).out.split('\n').filter(Boolean);
    await git(['-C', wt.repo, 'merge', '--abort']);
    if (conflicts.length) return { merged: false, conflicts };
    throw new HttpError(409, `Could not merge: ${m.err.trim().split('\n').pop()}`);
  }
  await removeWorktree(wt, false);
  return { merged: true };
}

/** Tira a pasta da tarefa; com force, apaga também o ramo e o trabalho que não foi juntado. */
export async function removeWorktree(wt: Worktree, force: boolean) {
  await git(['-C', wt.repo, 'worktree', 'remove', ...(force ? ['--force'] : []), wt.path]);
  await git(['-C', wt.repo, 'worktree', 'prune']);
  await git(['-C', wt.repo, 'branch', force ? '-D' : '-d', wt.branch]);
}

/** Fecha a tarefa na conversa (depois de juntar ou descartar). */
export function closeTask(threadId: string, outcome: 'merged' | 'discarded') {
  const t = findThread(threadId);
  if (!t?.worktree) return;
  t.worktree = { ...t.worktree, closed: outcome };
  save();
  bus.emit({ type: 'thread', thread: t });
}

export const openTasks = (projectId: string) => db.threads.filter((t) => t.worktree?.projectId === projectId && !t.worktree.closed);
