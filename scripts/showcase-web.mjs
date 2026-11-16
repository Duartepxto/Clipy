// Showcase da app do telemóvel num só take, a funcionar de verdade, gravado num browser em modo
// telemóvel (a mesma página que corre dentro da app Android). Abre a página de ligação, deixa a
// intro acontecer, escreve o endereço e o código, entra, passa pelos separadores, abre o Clipy,
// pergunta-lhe uma coisa e espera pela resposta verdadeira. Sem cortes.
//
//   node scripts/showcase-web.mjs [--server http://127.0.0.1:8881] [--phone http://127.0.0.1:8879]
//                                 [--setup http://127.0.0.1:8899/setup.html] [--out docs/media/showcase-phone.mp4]
//
// Precisa: o Clipy a correr com o acesso do telemóvel ligado, as páginas da app Android servidas
// por HTTP (python -m http.server na pasta android/app/src/main/assets) e o Edge ou o Chrome.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import ffmpeg from 'ffmpeg-static';

const root = resolve(import.meta.dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SERVER = arg('--server', 'http://127.0.0.1:8881');
const PHONE = arg('--phone', 'http://127.0.0.1:8879');
const SETUP = arg('--setup', 'http://127.0.0.1:8899/setup.html');
const OUT = resolve(root, arg('--out', 'docs/media/showcase-phone.mp4'));
const ASK = arg('--ask', 'Hi Clipy! Which agents do I have and what does each one do? Keep it short.');
const W = 393, H = 852, DPR = 2.75; // um telemóvel de hoje (1080 × 2343)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...m) => console.log(new Date().toISOString().slice(11, 19), ...m);
const BROWSERS = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
const exe = BROWSERS.find(existsSync);
if (!exe) throw new Error('Não encontrei o Edge nem o Chrome.');

// ── o browser e a ligação de depuração ──
const profile = join(tmpdir(), `clipy-show-${Date.now()}`);
const port = 9555;
const br = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--headless=new', `--window-size=${W},${H}`, '--hide-scrollbars', '--mute-audio', '--no-first-run', '--disable-features=Translate', 'about:blank'], { stdio: 'ignore' });
let list = [];
for (let i = 0; i < 40 && !list.length; i++) { await sleep(250); try { list = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((p) => p.type === 'page'); } catch { /* ainda a abrir */ } }
const ws = new WebSocket(list[0].webSocketDebuggerUrl);
await new Promise((ok) => (ws.onopen = ok));
let nid = 0;
const waiting = new Map();
const handlers = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); }
  else if (d.method) handlers.forEach((h) => h(d));
};
const send = (method, params = {}) => new Promise((ok) => { const id = ++nid; waiting.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
const waitFor = async (expr, ms = 20000) => {
  const t = Date.now();
  while (Date.now() - t < ms) { try { if (await evaluate(expr)) return true; } catch { /* a mudar de página */ } await sleep(150); }
  throw new Error(`Não apareceu: ${expr}`);
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36' });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
// a ponte da app Android (o que o MainActivity faz) e o círculo que mostra onde se toca
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  if (!window.ClipyAndroid && location.pathname.endsWith('setup.html')) window.ClipyAndroid = {
    server: () => '', retry() {}, forget() {}, listen() {}, cancel() {},
    connect(u, c) { const url = /^https?:/.test(u) ? u : 'http://' + u; setTimeout(() => { location.href = url.replace(/\\/$/, '') + '/#pair=' + c; }, 500); },
  };
  window.__touch = (x, y) => {
    const d = document.createElement('i');
    d.style.cssText = 'position:fixed;left:'+(x-22)+'px;top:'+(y-22)+'px;width:44px;height:44px;border-radius:50%;background:rgba(255,255,255,.28);border:1.5px solid rgba(255,255,255,.55);z-index:2147483647;pointer-events:none;transition:transform .45s cubic-bezier(.2,.8,.2,1),opacity .45s;';
    document.documentElement.appendChild(d);
    requestAnimationFrame(() => { d.style.transform = 'scale(1.5)'; d.style.opacity = '0'; });
    setTimeout(() => d.remove(), 600);
  };` });

// ── gravar: cada fotograma que a página desenha, com a hora ──
const frames = join(tmpdir(), `clipy-show-frames-${Date.now()}`);
mkdirSync(frames, { recursive: true });
const shot = [];
handlers.push((d) => {
  if (d.method !== 'Page.screencastFrame') return;
  const f = join(frames, `${String(shot.length).padStart(5, '0')}.jpg`);
  writeFileSync(f, Buffer.from(d.params.data, 'base64'));
  shot.push({ f, t: d.params.metadata.timestamp });
  send('Page.screencastFrameAck', { sessionId: d.params.sessionId });
});

/** Toca no centro de um elemento (seletor CSS, ou texto de um botão) com um toque de dedo. */
async function tap(sel, { text = false } = {}) {
  const r = await evaluate(`(() => {
    const el = ${text ? `[...document.querySelectorAll('button,a')].find((b) => b.offsetParent && b.textContent.trim().includes(${JSON.stringify(sel)}))` : `document.querySelector(${JSON.stringify(sel)})`};
    if (!el) return null; el.scrollIntoView({ block: 'nearest' });
    const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  })()`);
  if (!r) throw new Error(`Não encontrei: ${sel}`);
  await evaluate(`window.__touch && __touch(${r.x}, ${r.y})`);
  const pt = [{ x: r.x, y: r.y, radiusX: 8, radiusY: 8, force: 1, id: 1 }];
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
  await sleep(70);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  log('toque', sel);
}
async function tapUntil(sel, cond, o) {
  for (let i = 0; i < 4; i++) { await tap(sel, o); try { await waitFor(cond, 2500); return; } catch { log('outra vez', sel); } }
  throw new Error(`O toque em ${sel} não fez nada`);
}
/** Escreve letra a letra, ao ritmo de quem escreve no telemóvel. */
async function type(s, ms = 55) {
  for (const ch of s) { await send('Input.insertText', { text: ch }); await sleep(ms + Math.random() * 40); }
}
async function scroll(sel, top) { await evaluate(`document.querySelector(${JSON.stringify(sel)}).scrollTo({ top: ${top}, behavior: 'smooth' })`); }

// ── o filme ──
await send('Page.navigate', { url: SETUP });
await waitFor(`!!document.getElementById('go')`);
await send('Page.startScreencast', { format: 'jpeg', quality: 88, everyNthFrame: 1 });
log('a gravar');
await sleep(5200); // a intro: as partículas juntam-se, os olhos abrem, o texto entra

await tapUntil('#go', `!document.getElementById('s-how').hidden`);
await sleep(2200);
await tapUntil('#manual', `!document.getElementById('s-code').hidden`);
await sleep(1200);
const pair = await (await fetch(`${SERVER}/api/phone-access/pair`, { method: 'POST', headers: { 'X-Clipy': '1', 'Content-Type': 'application/json' }, body: '{}' })).json();
await tap('#u');
await evaluate(`document.getElementById('u').value = ''`);
await type(PHONE.replace(/^https?:\/\//, ''));
await sleep(400);
await tap('#c');
await type(pair.display.replace('-', ''), 90);
await sleep(700);
await evaluate('document.activeElement.blur()');
await sleep(300);
await tap('#f button[type=submit]');

await waitFor(`!!document.querySelector('.tabbar')`, 30000);
await sleep(4600); // a abertura de cada vez que abres a app, e o Clipy do início a formar-se

await scroll('.home-scroll', 380);
await sleep(1900);
await scroll('.home-scroll', 0);
await sleep(1500);
for (const t of ['Shown', 'Approve', 'Settings', 'Home']) {
  await tapUntil(t, `document.querySelector('.tabbar button.on')?.textContent.includes(${JSON.stringify(t)})`, { text: true });
  await sleep(1800);
}

await tapUntil('.h-row', `!!document.querySelector('textarea')`);
await sleep(1800);
// uma conversa nova, pelo seletor de conversas
await tapUntil('button[aria-label="Conversations"]', `!!document.querySelector('.threads')`);
await sleep(1400);
await tapUntil('New conversation', `!document.querySelector('.threads') && !document.querySelector('.msg')`, { text: true });
await sleep(1200);
const before = await evaluate(`document.querySelectorAll('.msg:not(.mine) .md').length`);
await tap('textarea');
await sleep(300);
await type(ASK, 45);
await sleep(600);
await tap('button.send');
log('à espera da resposta');
await evaluate('document.activeElement.blur()');
await waitFor(`(() => { const t = [...document.querySelectorAll('.msg:not(.mine) .md')]; return t.length > ${before} && !t[t.length - 1].classList.contains('streaming') && !document.querySelector('.send.stop'); })()`, 150000).catch(() => log('a resposta demorou demasiado'));
await sleep(7000);

await tap('.back');
await sleep(3000);
await send('Page.stopScreencast');
log('fim', shot.length, 'fotogramas');
ws.close();
br.kill();

// ── juntar os fotogramas num vídeo a 30 imagens por segundo, com os tempos reais ──
const list2 = join(frames, 'list.txt');
const lines = [];
for (let i = 0; i < shot.length; i++) {
  const dur = i < shot.length - 1 ? Math.max(0.001, shot[i + 1].t - shot[i].t) : 1.5;
  lines.push(`file '${shot[i].f.replace(/\\/g, '/')}'`, `duration ${dur.toFixed(4)}`);
}
lines.push(`file '${shot[shot.length - 1].f.replace(/\\/g, '/')}'`);
writeFileSync(list2, lines.join('\n'));
mkdirSync(dirname(OUT), { recursive: true });
execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list2, '-vf', 'fps=30,scale=1080:-2:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-movflags', '+faststart', OUT]);
rmSync(frames, { recursive: true, force: true });
rmSync(profile, { recursive: true, force: true });
log('vídeo →', OUT);
