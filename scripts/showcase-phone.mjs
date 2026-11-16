// Grava um showcase da app do telemóvel num só take, no emulador, com a app a funcionar
// de verdade: abrir, intro, ligar com o código, início, separadores, uma conversa com o
// Clipy e a resposta dele. Os toques são toques reais (adb), com os pontos de toque visíveis.
//
//   node scripts/showcase-phone.mjs [--server http://127.0.0.1:8881] [--phone-port 8879] [--out docs/media/showcase-phone.mp4]
//
// Precisa: emulador ligado (adb), a APK de depuração instalada (deixa ler a página para
// saber onde tocar) e o Clipy do computador a correr com o acesso do telemóvel ligado.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SERVER = arg('--server', 'http://127.0.0.1:8881');
const PHONE_PORT = arg('--phone-port', '8879');
const OUT = resolve(root, arg('--out', 'docs/media/showcase-phone.mp4'));
const SDK = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
const ADB = join(SDK, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
const PKG = 'app.clipy.phone';
const QUESTION = arg('--ask', 'Olá Clipy! Que agentes tenho e o que faz cada um? Responde curto.');

const adb = (...a) => execFileSync(ADB, a, { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...m) => console.log(new Date().toISOString().slice(11, 19), ...m);

// ── ler a página da app (WebView) por dentro ──
let port = 9333;
async function target() {
  // o processo da app que está a correr agora (depois de limpar os dados, é outro)
  let pid = '';
  try { pid = adb('shell', 'pidof', PKG).split(/\s+/)[0]; } catch { /* ainda a arrancar */ }
  if (!pid) throw new Error('A app ainda não está a correr.');
  adb('forward', `tcp:${port}`, `localabstract:webview_devtools_remote_${pid}`);
  const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  // a página visível: depois de ligar, a app (http) substitui a página local da ligação
  const pages = list.filter((p) => p.type === 'page');
  const page = pages.find((p) => p.url.startsWith('http') && JSON.parse(p.description || '{}').visible !== false) || pages.find((p) => JSON.parse(p.description || '{}').visible) || pages[0] || list[0];
  try { const d = JSON.parse(page.description || '{}'); if (d.width) web = { x: d.screenX || 0, y: d.screenY || 0, w: d.width, h: d.height }; } catch { /* sem descrição */ }
  return page.webSocketDebuggerUrl;
}
async function evaluate(expr) {
  const ws = new WebSocket(await target());
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
  const res = await new Promise((ok) => {
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) ok(d.result?.result?.value); };
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } }));
  });
  ws.close();
  return res;
}
const waitFor = async (expr, ms = 20000) => {
  const t = Date.now();
  while (Date.now() - t < ms) { try { if (await evaluate(expr)) return true; } catch { /* a página está a mudar */ } await sleep(250); }
  throw new Error(`Não apareceu: ${expr}`);
};

// onde está a WebView no ecrã (por baixo da barra de estado)
let web = null;
function webBounds() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml');
  const xml = adb('shell', 'cat', '/sdcard/ui.xml');
  const m = /class="android\.webkit\.WebView"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(xml);
  if (!m) throw new Error('Não encontrei a WebView no ecrã.');
  return { x: +m[1], y: +m[2], w: +m[3] - +m[1], h: +m[4] - +m[2] };
}
/** Toca no centro do elemento (seletor CSS, ou texto de um botão). */
async function tap(sel, { text = false } = {}) {
  const r = await evaluate(`(() => {
    const el = ${text ? `[...document.querySelectorAll('button,a,[role=button]')].find((b) => b.offsetParent && b.textContent.trim().includes(${JSON.stringify(sel)}))` : `document.querySelector(${JSON.stringify(sel)})`};
    if (!el) return null; el.scrollIntoView({ block: 'nearest' });
    const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, iw: innerWidth };
  })()`);
  if (!r) throw new Error(`Não encontrei: ${sel}`);
  if (!web) web = webBounds();
  const k = web.w / r.iw;
  const x = Math.round(web.x + r.x * k), y = Math.round(web.y + r.y * k);
  adb('shell', 'input', 'tap', String(x), String(y));
  log('toque', sel);
}
/** Toca e confirma que o toque teve efeito (se calhar a meio de uma animação, toca outra vez). */
async function tapUntil(sel, cond, opts = {}) {
  for (let i = 0; i < 4; i++) {
    await tap(sel, opts);
    try { await waitFor(cond, 2500); return; } catch { log('outra vez', sel); }
  }
  throw new Error(`O toque em ${sel} não fez nada`);
}
/** Escreve como se fosse no teclado. */
function type(s) {
  for (const word of s.split(/(\s+)/)) {
    if (!word) continue;
    if (/^\s+$/.test(word)) adb('shell', 'input', 'keyevent', '62');
    else adb('shell', 'input', 'text', word.replace(/(['"\\&|<>;()$`!?*])/g, '\\$1'));
  }
}

// ── o filme ──
mkdirSync(dirname(OUT), { recursive: true });
adb('shell', 'settings', 'put', 'system', 'show_touches', '1');
adb('shell', 'pm', 'clear', PKG);
adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
await sleep(1200);

log('a gravar');
const rec = spawn(ADB, ['shell', 'screenrecord', '--bit-rate', '12000000', '--time-limit', '180', '/sdcard/showcase.mp4']);
await sleep(1500);

// 1. abrir a app a partir do ecrã principal
adb('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1');
await sleep(1500);
await waitFor(`!!document.getElementById('go')`);
await sleep(4600); // a intro: as partículas juntam-se, os olhos abrem, o texto entra

// 2. ligar ao computador com o código
await tapUntil('#go', `!document.getElementById('s-how').hidden`);
await sleep(1400);
await tapUntil('#manual', `!document.getElementById('s-code').hidden`);
await sleep(1200);
const pair = await (await fetch(`${SERVER}/api/phone-access/pair`, { method: 'POST', headers: { 'X-Clipy': '1', 'Content-Type': 'application/json' }, body: '{}' })).json();
await evaluate(`document.getElementById('u').value = ''`);
await tap('#u');
type(`10.0.2.2:${PHONE_PORT}`);
await sleep(500);
await tap('#c');
type(pair.display.replace('-', ''));
await sleep(900);
await evaluate('document.activeElement && document.activeElement.blur()'); // fecha o teclado
await sleep(500);
await tap('#f button[type=submit]');

// 3. a app abre, com a abertura de cada vez
await sleep(2500);
await waitFor(`!!document.querySelector('.tabbar')`, 30000);
await sleep(4200); // deixa a abertura acabar e o Clipy do início formar-se

// 4. uma volta pelos separadores
await evaluate(`document.querySelector('.home-scroll').scrollTo({ top: 360, behavior: 'smooth' })`);
await sleep(1800);
await evaluate(`document.querySelector('.home-scroll').scrollTo({ top: 0, behavior: 'smooth' })`);
await sleep(1400);
for (const t of ['Mostrado', 'Aprovar', 'Definições', 'Início']) { await tapUntil(t, `document.querySelector('.tabbar button.on')?.textContent.includes(${JSON.stringify(t)})`, { text: true }); await sleep(1700); }

// 5. falar com o Clipy
await tapUntil('.h-row', `!!document.querySelector('textarea')`);
await sleep(1600);
const before = await evaluate(`document.querySelectorAll('.msg:not(.mine) .md').length`);
await tap('textarea');
await sleep(500);
type(QUESTION);
await sleep(700);
await tap('button.send');
log('à espera da resposta');
await sleep(400);
await evaluate('document.activeElement && document.activeElement.blur()');
// espera até o Clipy acabar de responder (uma mensagem nova, já sem estar a escrever)
await waitFor(`(() => { const t = [...document.querySelectorAll('.msg:not(.mine) .md')]; return t.length > ${before} && !t[t.length - 1].classList.contains('streaming') && !document.querySelector('.send.stop'); })()`, 120000).catch(() => log('a resposta demorou demasiado'));
await sleep(5000);

// 6. voltar ao início e acabar
await tap('.back');
await sleep(3000);

log('fim');
adb('shell', 'pkill', '-INT', 'screenrecord');
await new Promise((r) => rec.on('exit', r));
await sleep(1500);
adb('pull', '/sdcard/showcase.mp4', OUT);
log('vídeo →', OUT, existsSync(OUT) ? 'ok' : 'falhou');
