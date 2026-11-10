// Grava GIFs curtos da app real (Electron) para o README.
// Uso: node scripts/capture-gifs.mjs  (usa os dados em CLIPY_HOME)
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const shots = JSON.parse(process.env.CLIPY_SHOTS || '[]'); // [{name, open, frames, interval, delay, home}]
const electron = join('desktop', 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
for (const s of shots) {
  const dir = join(tmpdir(), 'clipy-gif', s.name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  execFileSync(electron, ['desktop'], {
    stdio: 'inherit', shell: process.platform === 'win32', timeout: 120000,
    env: { ...process.env, CLIPY_HOME: s.home || process.env.CLIPY_HOME, CLIPY_PORT: '8878', CLIPY_OPEN: s.open || '#notour', CLIPY_CAPTURE: join(dir, 'f%03d.png'), CLIPY_CAPTURE_FRAMES: String(s.frames || 40), CLIPY_CAPTURE_INTERVAL: String(s.interval || 70), CLIPY_CAPTURE_DELAY: String(s.delay || 4000), CLIPY_CAPTURE_QUIT: '1' },
  });
  execFileSync('python', [join('scripts', 'frames-to-gif.py'), dir, join('docs', 'media', `${s.name}.gif`), String(s.width || 960)], { stdio: 'inherit' });
}
