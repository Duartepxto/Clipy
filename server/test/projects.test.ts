import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'clipy-projects-'));
process.env.CLIPY_HOME = home;
process.env.CLIPY_WORKSPACE = join(home, 'agents');
const { db } = await import('../src/store.ts');
const { createProject, deleteProject, inProject } = await import('../src/projects.ts');

test('um agente está no projeto quando a pasta dele fica dentro da do projeto', () => {
  const p = { path: join(home, 'site') };
  assert.equal(inProject(p, join(home, 'site')), true);
  assert.equal(inProject(p, join(home, 'site', 'web')), true);
  assert.equal(inProject(p, join(home, 'site-old')), false);
  assert.equal(inProject(p, home), false);
  assert.equal(inProject(p, undefined), false);
});

test('criar um projeto pede uma pasta que exista, uma só vez', () => {
  const dir = join(home, 'app');
  mkdirSync(dir);
  assert.throws(() => createProject({ path: join(home, 'nope') }), /does not exist/);
  assert.throws(() => createProject({ path: 'relative/dir' }), /absolute/);
  const p = createProject({ path: dir });
  assert.equal(p.name, 'app');
  assert.throws(() => createProject({ path: dir + '/' }), /already/);
  deleteProject(p.id);
  assert.equal(db.projects.length, 0);
});
