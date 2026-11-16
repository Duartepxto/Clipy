// Faz o trailer do Clipy: constrói o site, grava site/trailer.html fotograma a fotograma no
// Electron, sintetiza a banda sonora e junta tudo num MP4 1080p.
// Uso: node scripts/render-trailer.mjs [--fps=60] [--from=s] [--to=s] [--no-build]
import { execFileSync, spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const ffmpeg = createRequire(import.meta.url)('ffmpeg-static');
const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const fps = Number(opt.fps) || 60;
const frames = join(tmpdir(), 'clipy-trailer-frames');
const wav = join(tmpdir(), 'clipy-trailer.wav');
const outFile = join(ROOT, 'site', 'public', 'media', 'trailer.mp4');

if (!opt['no-build'] && !opt['audio-only']) execFileSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['--filter', '@clipy/site', 'build'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
const dist = join(ROOT, 'site', 'dist');

// servidor estático para o site construído (os vídeos precisam de pedidos com intervalos)
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const rel = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^[\\/]+/, '');
  const f = resolve(dist, rel || 'index.html');
  if (!f.startsWith(dist) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404).end(); return; }
  const size = statSync(f).size, type = MIME[extname(f)] || 'application/octet-stream';
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  if (range) {
    const a = Number(range[1]), b = range[2] ? Number(range[2]) : size - 1;
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1 });
    createReadStream(f, { start: a, end: b }).pipe(res);
  } else { res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' }); createReadStream(f).pipe(res); }
});
await new Promise((ok) => server.listen(5290, '127.0.0.1', ok));

if (!opt['audio-only']) {
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });
const electron = join(ROOT, 'desktop', 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
const env = { ...process.env, TRAILER_URL: 'http://127.0.0.1:5290/trailer.html?record=1', TRAILER_OUT: frames, TRAILER_FPS: String(fps), TRAILER_FROM: String(opt.from || 0), TRAILER_TO: String(opt.to || 0) };
console.log('a gravar fotogramas…');
await new Promise((ok, fail) => {
  const p = spawn(electron, [join(ROOT, 'scripts', 'trailer-main.cjs')], { env, stdio: 'inherit', shell: process.platform === 'win32' });
  p.on('exit', (c) => (c === 0 ? ok() : fail(new Error(`electron saiu com ${c}`))));
});
server.close();
} else server.close();

console.log('a sintetizar a banda sonora…');
const dur = Number(opt.to) || 76;
execFileSync(process.execPath, [join(ROOT, 'scripts', 'trailer-audio.mjs'), wav, String(dur)], { stdio: 'inherit' });

// a voz: cada frase no seu tempo; a música baixa por baixo dela (sidechain) e sobe nas pausas
console.log('a misturar a voz…');
const { LINES } = await import('./trailer-voice.mjs');
const voiceDir = join(ROOT, 'site', 'trailer-voice');
const mix = join(tmpdir(), 'clipy-trailer-mix.wav');
const vin = LINES.flatMap((_, k) => ['-i', join(voiceDir, `l${k + 1}.mp3`)]);
const delays = LINES.map(([at], k) => `[${k + 1}:a]aresample=48000,adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)},volume=1.6[v${k}]`).join(';');
const vmix = `${LINES.map((_, k) => `[v${k}]`).join('')}amix=inputs=${LINES.length}:normalize=0,highpass=f=80,acompressor=threshold=0.12:ratio=3:attack=5:release=120,apad=whole_dur=${dur},asplit=2[voice][key]`;
const duck = `[0:a][key]sidechaincompress=threshold=0.03:ratio=7:attack=40:release=500:makeup=1[music]`;
const fin = `[music]volume=0.85[m];[m][voice]amix=inputs=2:normalize=0,alimiter=limit=0.95,atrim=0:${dur}[out]`;
execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', wav, ...vin, '-filter_complex', `${delays};${vmix};${duck};${fin}`, '-map', '[out]', '-ar', '48000', mix], { stdio: 'inherit' });

console.log('a juntar o vídeo…');
mkdirSync(join(ROOT, 'site', 'public', 'media'), { recursive: true });
const from = Number(opt.from) || 0;
execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-framerate', String(fps), '-i', join(frames, '%05d.jpg'), '-ss', String(from), '-i', mix,
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', outFile], { stdio: 'inherit' });
console.log('trailer →', outFile);
