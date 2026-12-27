// Prova que o terminal arranca a partir da app já empacotada (corre depois do instalador, na release).
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const release = resolve(import.meta.dirname, '../release');
const mac = process.platform === 'darwin';
const places = mac
  ? ['mac', 'mac-arm64'].map((d) => join(release, d, 'Clipy.app/Contents/Resources'))
  : [join(release, 'win-unpacked/resources')];
for (const place of places) {
  const pty = join(place, 'app.asar.unpacked/dist/pty');
  if (!existsSync(pty)) throw new Error(`Falta o terminal em ${pty}`);
  const has = readdirSync(join(pty, 'prebuilds'));
  for (const need of mac ? ['darwin-arm64', 'darwin-x64'] : ['win32-x64']) if (!has.includes(need)) throw new Error(`Falta ${need} em ${pty}`);
  const p = createRequire(import.meta.url)(join(pty, 'lib', 'index.js')).spawn(mac ? '/bin/sh' : 'cmd.exe', mac ? ['-c', 'echo pty-ok'] : ['/c', 'echo pty-ok'], { cols: 80, rows: 24 });
  await new Promise((ok, fail) => {
    let text = '';
    const late = setTimeout(() => fail(new Error(`O terminal não respondeu em ${place}`)), 20_000);
    p.onData((d) => { text += d; if (text.includes('pty-ok')) { clearTimeout(late); ok(); } });
  });
  console.log('terminal certo em', place);
}
process.exit(0);
