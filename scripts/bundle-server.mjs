// Junta o servidor num só ficheiro JS para o Electron e copia a app.
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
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
  external: ['bufferutil', 'utf-8-validate'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'warning',
});

if (!process.argv.includes('--server-only')) {
  const app = join(root, 'app', 'dist');
  if (!existsSync(app)) throw new Error('Corre primeiro: pnpm --filter @clipy/app build');
  rmSync(join(out, 'app'), { recursive: true, force: true });
  cpSync(app, join(out, 'app'), { recursive: true });
}
console.log('servidor empacotado em desktop/dist');
