// Junta o servidor num só ficheiro JS para o Electron e copia a app.
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'desktop', 'dist');
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [join(root, 'server', 'src', 'index.ts')],
  outfile: join(out, 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['bufferutil', 'utf-8-validate', '@lydell/node-pty'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'warning',
});

// o terminal precisa de um módulo nativo: vai inteiro, só o deste sistema, e fora do asar
// (no Mac vão os dois processadores: o mesmo computador compila o instalador de Intel e o de Apple Silicon)
const ptys = createRequire(createRequire(import.meta.url).resolve('@lydell/node-pty'));
rmSync(join(out, 'pty'), { recursive: true, force: true });
for (const arch of process.platform === 'darwin' && !process.argv.includes('--server-only') ? ['arm64', 'x64'] : [process.arch]) {
  const from = ptys.resolve(`@lydell/node-pty-${process.platform}-${arch}`);
  cpSync(dirname(dirname(realpathSync(from))), join(out, 'pty'), { recursive: true, filter: (f) => !/\.(?:pdb|map|md|ts)$/.test(f) });
}

if (!process.argv.includes('--server-only')) {
  const app = join(root, 'app', 'dist');
  if (!existsSync(app)) throw new Error('Corre primeiro: pnpm --filter @clipy/app build');
  rmSync(join(out, 'app'), { recursive: true, force: true });
  cpSync(app, join(out, 'app'), { recursive: true });
  const phone = join(root, 'phone', 'dist');
  if (!existsSync(phone)) throw new Error('Corre primeiro: pnpm --filter @clipy/phone build');
  rmSync(join(out, 'phone'), { recursive: true, force: true });
  cpSync(phone, join(out, 'phone'), { recursive: true });
}
console.log('servidor empacotado em desktop/dist');
