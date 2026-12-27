// Desenha, com o motor da marca, o Clipy a trabalhar para a notificação do Android (um ciclo
// sem salto) e as caras das outras personagens a branco, que o telemóvel pinta com a cor de cada agente.
// Uso: node scripts/notification-frames.mjs   (abre a página no browser do agent-browser)
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'android/app/src/main/res/drawable-nodpi');
mkdirSync(out, { recursive: true });
const FRAMES = 22;
const page = `<!doctype html><body style="background:#0b0a08"><script type="module">
import { drawAgent, SHAPES } from '/p.js';
const make = (W) => Object.assign(document.createElement('canvas'), { width: W, height: W });
const send = (name, c) => new Promise((ok) => c.toBlob(async (b) => { await fetch('/save/' + name, { method: 'POST', body: b }); ok(); }));
const W = 192, N = ${FRAMES}, DT = 0.1;
const self = { t0: -1e6 }; const shot = (t, w) => { const c = make(w); drawAgent(self, c.getContext('2d', { willReadFrequently: w < 100 }), w, { shape: 'clip', state: 'work', size: w, color: '#e6e8eb' }, t, t * 1000); return c; };
// procura o momento em que, N fotogramas depois, ele está quase na mesma posição: o ciclo fecha sem salto
const small = new Map(); const at = (k) => { if (!small.has(k)) small.set(k, shot(k * DT, 64).getContext('2d').getImageData(0, 0, 64, 64).data); return small.get(k); };
const apart = (a, b) => { let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] * a[i + 3] - b[i] * b[i + 3]); return d; };
let best = Infinity, from = 0;
for (let k = 20; k < 620; k++) { const d = apart(at(k), at(k + N)) + apart(at(k + 1), at(k + N + 1)); if (d < best) { best = d; from = k; } }
for (let i = 0; i < N; i++) {
  const c = make(W), big = Math.round(W * 1.4);
  c.getContext('2d').drawImage(shot((from + i) * DT, big), (W - big) / 2, (W - big) / 2); // mais perto: na notificação é pequeno
  await send('clip_work_' + String(i).padStart(2, '0'), c); document.body.append(c);
}
for (const shape of SHAPES.filter((s) => s !== 'you')) { const c = make(120); drawAgent({ t0: -1e6 }, c.getContext('2d'), 120, { shape, state: 'idle', size: 120, color: '#ffffff' }, 1.7, 1700); await send('face_' + shape, c); document.body.append(c); }
await fetch('/done', { method: 'POST' });
</script>`;
const done = Promise.withResolvers();
const server = createServer(async (req, res) => {
  const parts = []; for await (const c of req) parts.push(c);
  const save = /^\/save\/([a-z0-9_]+)$/.exec(req.url);
  if (save) writeFileSync(join(out, `${save[1]}.png`), Buffer.concat(parts));
  if (req.url === '/p.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(readFileSync(join(root, 'brand/mascot/clipy-particles.js'))); return; }
  if (req.url === '/') { res.setHeader('Content-Type', 'text/html'); res.end(page); return; }
  res.end();
  if (req.url === '/done') done.resolve();
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const ab = (...args) => promisify(execFile)('agent-browser', ['--session', 'clipy-frames', ...args], { shell: process.platform === 'win32', timeout: 30_000 });
await ab('open', `http://127.0.0.1:${server.address().port}/`);
const late = setTimeout(() => done.reject(new Error('A página não acabou de desenhar.')), 40_000);
await done.promise.finally(async () => { clearTimeout(late); if (process.argv[2]) await ab('screenshot', process.argv[2]); await ab('close'); server.close(); });
console.log('imagens prontas em', out);
