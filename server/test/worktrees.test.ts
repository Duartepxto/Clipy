import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'clipy-wt-'));
process.env.CLIPY_HOME = home;
process.env.CLIPY_WORKSPACE = join(home, 'agents');
const { createProject } = await import('../src/projects.ts');
const { createWorktree, mergeWorktree, removeWorktree, worktreeDiff, worktreeStatus, git } = await import('../src/worktrees.ts');

const repo = mkdtempSync(join(tmpdir(), 'clipy-repo-'));
const g = (...a: string[]) => execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
g('init', '-q', '-b', 'main');
writeFileSync(join(repo, 'a.txt'), 'one\n');
g('add', '-A'); g('commit', '-qm', 'first');
const project = createProject({ path: repo, name: 'Repo' });

test('uma tarefa trabalha numa pasta e ramo só dela, e junta ao ramo do projeto', async () => {
  const wt = await createWorktree(project, 'Add a greeting');
  assert.ok(existsSync(wt.path));
  assert.match(wt.branch, /^clipy\/add-a-greeting-/);
  assert.equal(wt.into, 'main');
  writeFileSync(join(wt.path, 'hello.txt'), 'hi\n');
  writeFileSync(join(wt.path, 'a.txt'), 'one\ntwo\n');
  const st = await worktreeStatus(wt);
  assert.deepEqual(st.files.map((f) => f.path).sort(), ['a.txt', 'hello.txt']);
  assert.match(await worktreeDiff(wt), /\+two/);
  assert.equal(readFileSync(join(repo, 'a.txt'), 'utf8').replace(/\r/g, ''), 'one\n', 'o projeto não muda antes de juntar');
  const r = await mergeWorktree(wt, 'Add a greeting');
  assert.equal(r.merged, true);
  assert.equal(readFileSync(join(repo, 'hello.txt'), 'utf8').replace(/\r/g, ''), 'hi\n');
  assert.equal(existsSync(wt.path), false);
  assert.equal((await git(['-C', repo, 'branch', '--list', wt.branch])).out.trim(), '');
});

test('com conflito, juntar aborta e diz os ficheiros; descartar apaga o ramo', async () => {
  const wt = await createWorktree(project, 'Change a');
  writeFileSync(join(wt.path, 'a.txt'), 'from the task\n');
  writeFileSync(join(repo, 'a.txt'), 'from the user\n');
  g('commit', '-qam', 'user edit');
  const r = await mergeWorktree(wt, 'Change a');
  assert.equal(r.merged, false);
  assert.deepEqual(r.conflicts, ['a.txt']);
  assert.equal(readFileSync(join(repo, 'a.txt'), 'utf8').replace(/\r/g, ''), 'from the user\n', 'o projeto fica como estava');
  assert.equal((await git(['-C', repo, 'status', '--porcelain'])).out.trim(), '');
  await removeWorktree(wt, true);
  assert.equal(existsSync(wt.path), false);
});
