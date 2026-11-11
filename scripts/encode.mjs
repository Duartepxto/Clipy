// Transforma os fotogramas gravados pelo Electron (CLIPY_RECORD, nomes "ms-n.jpg") em
// MP4 (site e trailer) e GIF (README), com o ritmo real da gravação.
// Uso: node scripts/encode.mjs <pasta> <saída sem extensão> [--gif] [--mp4] [--width=1600] [--gif-width=800] [--from=ms] [--to=ms] [--fps=30]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const ffmpeg = createRequire(import.meta.url)('ffmpeg-static');
const [dir, out, ...rest] = process.argv.slice(2);
if (!dir || !out) { console.error('uso: node scripts/encode.mjs <pasta> <saída> [--gif] [--mp4]'); process.exit(1); }
const opt = Object.fromEntries(rest.map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const fps = Number(opt.fps) || 30;
const from = Number(opt.from) || 0;
const to = Number(opt.to) || Infinity;

const frames = readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort()
  .map((f) => ({ f: resolve(dir, f), ms: Number(f.split('-')[0]) }))
  .filter((x) => x.ms >= from && x.ms <= to);
if (frames.length < 2) { console.error('poucos fotogramas em', dir); process.exit(1); }

// lista para o demuxer "concat": cada fotograma dura até ao seguinte (ritmo real)
const list = join(dir, '_list.txt');
const lines = [];
for (let i = 0; i < frames.length; i++) {
  const next = frames[i + 1]?.ms ?? frames[i].ms + 1000 / fps;
  lines.push(`file '${frames[i].f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`, `duration ${Math.max(0.001, (next - frames[i].ms) / 1000).toFixed(4)}`);
}
lines.push(`file '${frames[frames.length - 1].f.replace(/\\/g, '/')}'`);
writeFileSync(list, lines.join('\n'));
mkdirSync(dirname(resolve(out)), { recursive: true });
const run = (args) => execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, ...args], { stdio: 'inherit' });

const width = Number(opt.width) || 1600;
if (opt.mp4 || !opt.gif) {
  run(['-vf', `fps=${fps},scale='trunc(min(${width},iw)/2)*2':-2:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', String(opt.crf || 20), '-movflags', '+faststart', `${out}.mp4`]);
  console.log('→', `${out}.mp4`);
}
if (opt.gif) {
  const gw = Number(opt['gif-width']) || 760, gfps = Number(opt['gif-fps']) || 12;
  const pal = join(dir, '_pal.png');
  run(['-vf', `fps=${gfps},scale=${gw}:-1:flags=lanczos,palettegen=max_colors=144:stats_mode=diff`, pal]);
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-i', pal,
    '-lavfi', `fps=${gfps},scale=${gw}:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=sierra2_4a:diff_mode=rectangle`, `${out}.gif`], { stdio: 'inherit' });
  if (existsSync(pal)) rmSync(pal);
  console.log('→', `${out}.gif`);
}
rmSync(list);
