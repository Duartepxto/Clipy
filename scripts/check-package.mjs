// Prova que o terminal arranca dentro da app já empacotada (corre depois do instalador, na release).
// Usa o próprio Electron da app, e carrega o módulo de dentro do app.asar, como a app faz.
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const release = resolve(import.meta.dirname, '../release');
const mac = process.platform === 'darwin';
const apps = mac
  ? [['mac-arm64', 'arm64'], ['mac', 'x64']].map(([d, arch]) => ({ arch, run: join(release, d, 'Clipy.app/Contents/MacOS/Clipy'), res: join(release, d, 'Clipy.app/Contents/Resources') }))
  : [{ arch: 'x64', run: join(release, 'win-unpacked/Clipy.exe'), res: join(release, 'win-unpacked/resources') }];
const code = `
const p = require(process.env.PTY).spawn(process.platform === 'win32' ? 'cmd.exe' : '/bin/sh', process.platform === 'win32' ? ['/c', 'echo pty-ok'] : ['-c', 'echo pty-ok'], { cols: 80, rows: 24 });
let text = '';
p.onData((d) => { text += d; if (text.includes('pty-ok')) { console.log('pty-ok ' + process.arch); process.exit(0); } });
setTimeout(() => process.exit(9), 20000);`;
let bad = 0;
for (const { arch, run, res } of apps) {
  if (!existsSync(run)) throw new Error(`Falta ${run}`);
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', PTY: join(res, 'app.asar/dist/pty/lib/index.js') };
  // a app de Intel num Mac Apple Silicon é traduzida na primeira vez, o que pode demorar mais de um minuto
  const go = (js) => { const at = Date.now(); const r = spawnSync(run, ['-e', js], { encoding: 'utf8', timeout: 180_000, env }); return { ...r, took: `${Math.round((Date.now() - at) / 1000)} s` }; };
  const first = go('console.log("electron " + process.arch)');
  const r = go(code), ok = r.stdout?.includes(`pty-ok ${arch}`);
  if (!ok) bad++;
  console.log(ok ? 'terminal certo:' : 'terminal FALHOU:', arch, `(arranque ${first.stdout?.trim()} em ${first.took}, terminal em ${r.took})`, ok ? '' : `${r.error || ''} ${r.status} ${r.stdout} ${r.stderr}`);
  if (mac) for (const a of ['arm64', 'x64']) { const h = join(res, `app.asar.unpacked/dist/pty/prebuilds/darwin-${a}/spawn-helper`); console.log(' ', a, 'spawn-helper', existsSync(h) ? (statSync(h).mode & 0o777).toString(8) : 'falta'); }
}
process.exit(bad ? 1 : 0);
