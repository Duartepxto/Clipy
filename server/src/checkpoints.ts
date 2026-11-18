// Pontos de restauro: antes de cada turno, um instantâneo da pasta do agente num
// repositório git À PARTE (~/.clipy/checkpoints/<agente>.git, com a pasta do agente como
// work-tree). A pasta do agente não ganha nada — nem um .git — e um git do utilizador que
// lá esteja não é tocado. No fim do turno, se mudaram ficheiros, a conversa mostra
// "Changed N files · Undo"; desfazer devolve os ficheiros ao que eram antes desse turno
// (e tira primeiro outro instantâneo, para se poder refazer).
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Agent } from '../../shared/types.ts';
import { HOME } from './store.ts';
import { which } from './util.ts';

const EXCLUDE = [
  // a memória tem o seu próprio arquivo: desfazer o trabalho não apaga o que o agente aprendeu
  '/MEMORY.md', '/memory/',
  '.git/', 'node_modules/', '.venv/', 'venv/', '__pycache__/', 'dist/', 'build/', 'release/', 'out/', '.next/', '.cache/', '.gradle/', 'target/',
  '*.log', '.DS_Store', 'Thumbs.db', '*.tmp',
  // binários grandes: não se desfazem por aqui (e não enchem o disco)
  '*.exe', '*.msi', '*.dmg', '*.apk', '*.aab', '*.iso', '*.zip', '*.7z', '*.rar', '*.tar', '*.gz', '*.asar', '*.blockmap',
  '*.mp4', '*.mov', '*.mkv', '*.avi', '*.webm', '*.wav', '*.mp3', '*.flac', '*.psd', '*.sqlite', '*.db',
];
const MAX_FILE_MB = 20;
const TIMEOUT = 20_000;

const gitDir = (a: Agent) => join(HOME, 'checkpoints', `${a.id}.git`);
let hasGit: boolean | null = null;
const gitOk = () => (hasGit ??= !!which('git'));

function git(a: Agent, args: string[], timeout = TIMEOUT): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise((done) => {
    execFile('git', ['--git-dir', gitDir(a), '--work-tree', a.cwd, '-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', '-c', 'core.quotepath=false', ...args],
      { cwd: a.cwd, timeout, maxBuffer: 16 * 1024 * 1024, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'Clipy', GIT_AUTHOR_EMAIL: 'clipy@localhost', GIT_COMMITTER_NAME: 'Clipy', GIT_COMMITTER_EMAIL: 'clipy@localhost' } },
      (e, out, err) => done({ ok: !e, out: String(out), err: String(err) }));
  });
}

async function ensureRepo(a: Agent): Promise<boolean> {
  if (!gitOk() || !existsSync(a.cwd)) return false;
  const dir = gitDir(a);
  if (!existsSync(join(dir, 'HEAD'))) {
    mkdirSync(dir, { recursive: true });
    const r = await git(a, ['init', '-q']);
    if (!r.ok) return false;
    mkdirSync(join(dir, 'info'), { recursive: true });
    writeFileSync(join(dir, 'info', 'exclude'), EXCLUDE.join('\n') + '\n');
  }
  return true;
}

/** Tira um instantâneo da pasta do agente. Devolve o commit (ou null se não deu). */
export async function snapshot(a: Agent, label: string): Promise<string | null> {
  try {
    if (!(await ensureRepo(a))) return null;
    if (!(await git(a, ['add', '-A', '--', '.'])).ok) return null;
    // repositórios criados antes desta regra: a memória deixa de ser seguida
    await git(a, ['rm', '-r', '--cached', '-q', '--ignore-unmatch', '--', 'MEMORY.md', 'memory']);
    // ficheiros gigantes não entram (vídeos, dumps): o instantâneo fica leve
    const staged = await git(a, ['diff', '--cached', '--name-only', '-z']);
    const big = staged.out.split('\0').filter(Boolean).filter((f) => { try { return statSync(join(a.cwd, f)).size > MAX_FILE_MB * 1024 * 1024; } catch { return false; } });
    if (big.length) await git(a, ['rm', '--cached', '-q', '--', ...big]);
    const c = await git(a, ['commit', '-q', '--allow-empty', '--no-verify', '-m', label]);
    if (!c.ok) return null;
    const h = await git(a, ['rev-parse', 'HEAD']);
    return h.ok ? h.out.trim() : null;
  } catch { return null; }
}

/** O que mudou na pasta desde o commit (ficheiros novos, alterados, apagados). */
export async function changedSince(a: Agent, commit: string): Promise<string[]> {
  if (!(await ensureRepo(a))) return [];
  await git(a, ['add', '-A', '--', '.']);
  const d = await git(a, ['diff', '--cached', '--name-only', '-z', commit]);
  return d.ok ? d.out.split('\0').filter(Boolean) : [];
}

/**
 * Volta a pasta ao commit: os ficheiros alterados ou apagados desde então voltam ao que eram,
 * os criados depois são apagados. Tira antes um instantâneo do estado atual (para refazer).
 */
export async function restore(a: Agent, commit: string): Promise<{ files: string[]; redo: string | null }> {
  if (!(await ensureRepo(a))) throw new Error('git isn’t available, so there is nothing to undo.');
  if (!(await git(a, ['cat-file', '-e', `${commit}^{commit}`])).ok) throw new Error('That restore point no longer exists.');
  const redo = await snapshot(a, `before undo to ${commit.slice(0, 8)}`);
  const d = await git(a, ['diff', '--name-status', '-z', commit, 'HEAD']);
  if (!d.ok) throw new Error('Couldn’t compare the files.');
  const parts = d.out.split('\0').filter(Boolean);
  const files: string[] = [];
  const back: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const st = parts[i];
    if (/^[RC]/.test(st)) { const from = parts[++i], to = parts[++i]; files.push(to); back.push(from); safeRemove(a, to); continue; }
    const f = parts[++i];
    files.push(f);
    if (st === 'A') safeRemove(a, f); else back.push(f);
  }
  if (back.length) {
    const r = await git(a, ['checkout', commit, '--', ...back]);
    if (!r.ok) throw new Error(`Couldn’t restore some files: ${r.err.trim().slice(0, 200)}`);
  }
  await git(a, ['add', '-A', '--', '.']);
  await git(a, ['commit', '-q', '--allow-empty', '--no-verify', '-m', `undo to ${commit.slice(0, 8)}`]);
  return { files, redo };
}

function safeRemove(a: Agent, rel: string) {
  const f = resolve(a.cwd, rel);
  if (!f.startsWith(resolve(a.cwd))) return;
  try { rmSync(f, { force: true }); } catch { /* já não existe */ }
}

/** Apaga os pontos de restauro de um agente (ex.: quando é apagado). */
export function dropCheckpoints(a: Agent) { try { rmSync(gitDir(a), { recursive: true, force: true }); } catch { /* ignora */ } }
