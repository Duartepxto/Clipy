import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Agent } from '../../shared/types.ts';

const home = mkdtempSync(join(tmpdir(), 'clipy-home-'));
process.env.CLIPY_HOME = home;
const { changedSince, restore, snapshot } = await import('../src/checkpoints.ts');

test('pontos de restauro: desfazer devolve os ficheiros e apaga os criados; refazer volta ao depois', async () => {
  const cwd = join(home, 'Max');
  mkdirSync(join(cwd, 'src'), { recursive: true });
  writeFileSync(join(cwd, 'src', 'app.ts'), 'const a = 1;\n');
  writeFileSync(join(cwd, 'README.md'), '# Max\n');
  mkdirSync(join(cwd, 'node_modules', 'x'), { recursive: true });
  writeFileSync(join(cwd, 'node_modules', 'x', 'index.js'), 'big');
  const max = { id: 'ag_max', name: 'Max', cwd } as Agent;

  writeFileSync(join(cwd, 'MEMORY.md'), '# Max — memory\n');
  const before = await snapshot(max, 'before turn');
  assert.ok(before, 'precisa do git instalado');
  // o turno: muda um, cria um, apaga um
  writeFileSync(join(cwd, 'src', 'app.ts'), 'const a = 2;\n');
  writeFileSync(join(cwd, 'src', 'new.ts'), 'export {};\n');
  rmSync(join(cwd, 'README.md'));
  writeFileSync(join(cwd, 'node_modules', 'x', 'index.js'), 'changed');
  writeFileSync(join(cwd, 'MEMORY.md'), '# Max — memory\n- 2026-11-18 · learned something\n');
  const changed = (await changedSince(max, before!)).sort();
  assert.deepEqual(changed, ['README.md', 'src/app.ts', 'src/new.ts']);

  const r = await restore(max, before!);
  assert.equal(readFileSync(join(cwd, 'src', 'app.ts'), 'utf8'), 'const a = 1;\n');
  assert.ok(existsSync(join(cwd, 'README.md')));
  assert.ok(!existsSync(join(cwd, 'src', 'new.ts')));
  assert.equal(readFileSync(join(cwd, 'node_modules', 'x', 'index.js'), 'utf8'), 'changed'); // excluído: não se mexe
  assert.ok(!existsSync(join(cwd, '.git')), 'a pasta do agente não ganha um .git');
  assert.match(readFileSync(join(cwd, 'MEMORY.md'), 'utf8'), /learned something/, 'desfazer não apaga a memória');

  await restore(max, r.redo!);
  assert.equal(readFileSync(join(cwd, 'src', 'app.ts'), 'utf8'), 'const a = 2;\n');
  assert.ok(existsSync(join(cwd, 'src', 'new.ts')));
  assert.ok(!existsSync(join(cwd, 'README.md')));
});
