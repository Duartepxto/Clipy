// Prova que o terminal arranca dentro da app já empacotada (corre depois do instalador, na release).
// Usa o próprio Electron da app, e carrega o módulo de dentro do app.asar, como a app faz.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const release = resolve(import.meta.dirname, '../release');
const mac = process.platform === 'darwin';
const apps = mac
  ? [['mac', 'x64'], ['mac-arm64', 'arm64']].map(([d, arch]) => ({ arch, run: join(release, d, 'Clipy.app/Contents/MacOS/Clipy'), res: join(release, d, 'Clipy.app/Contents/Resources') }))
  : [{ arch: 'x64', run: join(release, 'win-unpacked/Clipy.exe'), res: join(release, 'win-unpacked/resources') }];
const code = `
const p = require(process.env.PTY).spawn(process.platform === 'win32' ? 'cmd.exe' : '/bin/sh', process.platform === 'win32' ? ['/c', 'echo pty-ok'] : ['-c', 'echo pty-ok'], { cols: 80, rows: 24 });
let text = '';
p.onData((d) => { text += d; if (text.includes('pty-ok')) { console.log('pty-ok ' + process.arch); process.exit(0); } });
setTimeout(() => process.exit(9), 20000);`;
for (const { arch, run, res } of apps) {
  if (!existsSync(run)) throw new Error(`Falta ${run}`);
  const r = spawnSync(run, ['-e', code], { encoding: 'utf8', timeout: 60_000, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PTY: join(res, 'app.asar/dist/pty/lib/index.js') } });
  if (!r.stdout?.includes(`pty-ok ${arch}`)) throw new Error(`O terminal não arrancou em ${run}: ${r.error || ''} ${r.status} ${r.stdout} ${r.stderr}`);
  console.log('terminal certo:', arch);
}
