// O trailer do Clipy: tudo é função do tempo, por isso grava-se fotograma a fotograma
// (scripts/render-trailer.mjs chama window.__frame(t)) e também se vê em tempo real.
import '../../brand/tokens.css';
import './trailer.css';
import { renderIntro } from '../../brand/mascot/clip-wire.js';

const W = 1920, H = 1080;
export const DURATION = 62;

// ── utilitários ──
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const out = (t: number) => 1 - Math.pow(1 - t, 3);
const outExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ── palco ──
const stage = document.getElementById('stage')!;
stage.innerHTML = `
  <canvas id="bg" width="${W}" height="${H}"></canvas>
  <canvas id="fx" width="${W}" height="${H}"></canvas>
  <canvas id="clip" width="${W}" height="${H}"></canvas>
  <div id="cards"></div>
  <div id="caps"></div>
  <div id="title" class="title"><b>Clipy</b><span>Agentes que ficam contigo.</span></div>
  <div id="end" class="endcard"><b>Clipy</b><span>Grátis para Windows e Mac · com app para o telemóvel</span><em>github.com/Duartepxto/Clipy</em></div>
  <div id="fade"></div>`;
const bg = (document.getElementById('bg') as HTMLCanvasElement).getContext('2d')!;
const fx = (document.getElementById('fx') as HTMLCanvasElement).getContext('2d')!;
const clipCanvas = document.getElementById('clip') as HTMLCanvasElement;
const clip = clipCanvas.getContext('2d')!;
const $ = (id: string) => document.getElementById(id)!;

// ── cenas com vídeos reais da app ──
interface Scene { id: string; src: string; a: number; b: number; kick: string; title: string; accent: string; sub: string; phone?: boolean; tint: string; speed?: number; off?: number; origin?: string; zoom?: number }
const SCENES: Scene[] = [
  { id: 'map', src: './media/map.mp4', a: 15.6, b: 23, kick: '01 · A EQUIPA', title: 'Uma equipa', accent: 'à tua volta.', sub: 'Claude Code e OpenCode, no teu computador, com as tuas contas.', tint: '#7db4ff', speed: 1.15, off: 1.5, origin: '50% 45%', zoom: 0.16 },
  { id: 'revolver', src: './media/revolver.mp4', a: 23, b: 29, kick: '02 · O REVÓLVER', title: 'Cada um com os', accent: 'seus sistemas.', sub: 'Gira, escolhe, abre ao lado.', tint: '#ff8a5c', off: 0.8, origin: '22% 55%', zoom: 0.22 },
  { id: 'chat', src: './media/chat.mp4', a: 29, b: 35.5, kick: '03 · A CONVERSA', title: 'Tu aprovas', accent: 'o que importa.', sub: 'Vês cada passo. Antes de mexer, pergunta.', tint: '#7cf0c8', speed: 1.9, off: 4, origin: '88% 45%', zoom: 0.3 },
  { id: 'show', src: './media/show.mp4', a: 35.5, b: 41, kick: '04 · MOSTRAM-TE', title: 'Mostram-te', accent: 'o que fizeram.', sub: 'Uma página, um PDF, o ecrã. À escala real.', tint: '#ffb04d', speed: 1.0, off: 6.8, origin: '42% 42%', zoom: 0.14 },
  { id: 'handoff', src: './media/handoff.mp4', a: 41, b: 46.5, kick: '05 · ENTRE ELES', title: 'E falam', accent: 'uns com os outros.', sub: 'Pedidos e respostas a viajar pelo mapa.', tint: '#c6e86b', speed: 1.6, off: 2, origin: '50% 40%', zoom: 0.18 },
  { id: 'phone', src: './media/phone.mp4', a: 46.5, b: 51.5, kick: '06 · NO BOLSO', title: 'Contigo,', accent: 'no bolso.', sub: 'Emparelha com um QR. Aprova onde estiveres.', tint: '#7db4ff', phone: true, speed: 2.2, off: 9 },
  { id: 'themes', src: './media/themes.mp4', a: 51.5, b: 55.2, kick: '07 · CINCO CÉUS', title: 'Debaixo do céu', accent: 'que escolheres.', sub: 'Brasa, Noite, Pôr do sol, Aurora, Oceano.', tint: '#ff7a5c', speed: 1.7, off: 0.6, origin: '50% 50%', zoom: 0.1 },
];
const cards = $('cards'), caps = $('caps');
const vids: Record<string, HTMLVideoElement> = {};
for (const s of SCENES) {
  const card = document.createElement('div');
  card.className = s.phone ? 'card phone' : 'card';
  card.id = `card-${s.id}`;
  const v = document.createElement('video');
  v.src = s.src; v.muted = true; v.preload = 'auto'; v.playsInline = true;
  card.append(v);
  if (s.phone) card.insertAdjacentHTML('beforeend', '<i class="notch"></i>');
  cards.append(card);
  vids[s.id] = v;
  const cap = document.createElement('div');
  cap.className = 'cap'; cap.id = `cap-${s.id}`;
  cap.innerHTML = `<span class="kick">${s.kick}</span><h2>${s.title}<br><em style="--tint:${s.tint}">${s.accent}</em></h2><p>${s.sub}</p>`;
  caps.append(cap);
}

// ── estrelas (fundo) ──
const R = rng(11);
const STARS = Array.from({ length: 260 }, () => ({ x: R() * W, y: R() * H, r: 0.4 + R() * 1.3, ph: R() * 6.28, sp: 0.3 + R() * 1.2, d: 0.2 + R() * 0.8 }));
function drawBg(t: number) {
  const g = bg.createRadialGradient(W / 2, H * 1.15, 0, W / 2, H * 1.15, H * 1.3);
  g.addColorStop(0, '#16224f'); g.addColorStop(0.55, '#0a1024'); g.addColorStop(1, '#05070f');
  bg.fillStyle = g; bg.fillRect(0, 0, W, H);
  for (const s of STARS) {
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
    const x = (s.x + t * 6 * s.d) % W;
    bg.fillStyle = `rgba(235,240,255,${0.55 * tw * s.d})`;
    bg.beginPath(); bg.arc(x, s.y, s.r, 0, 6.283); bg.fill();
  }
}

// ── texto feito de partículas (abertura) ──
interface Dot { sx: number; sy: number; tx: number; ty: number; d: number; vx: number; vy: number; r: number; warm: boolean; li: number }
let DOTS: Dot[] = [];
const LINES = [
  { text: 'Dez chats abertos.', y: 400, at: 0.35 },
  { text: 'Dez agentes.', y: 540, at: 1.45 },
  { text: 'Nenhum sabe do outro.', y: 680, at: 2.55 },
];
const EXPLODE = 4.15;
function buildDots() {
  const off = document.createElement('canvas'); off.width = W; off.height = H;
  const o = off.getContext('2d', { willReadFrequently: true })!;
  const r = rng(5);
  DOTS = [];
  LINES.forEach((L, li) => {
    o.clearRect(0, 0, W, H);
    o.fillStyle = '#fff'; o.textAlign = 'center'; o.textBaseline = 'middle';
    o.font = `700 ${li === 2 ? 112 : 112}px "Bricolage Grotesque"`;
    o.fillText(L.text, W / 2, L.y);
    const img = o.getImageData(0, 0, W, H).data;
    const step = 3;
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
      if (img[(y * W + x) * 4 + 3] < 140) continue;
      const ang = r() * 6.283, dist = 300 + r() * 900;
      const ex = x - W / 2, ey = y - H / 2, len = Math.hypot(ex, ey) || 1;
      DOTS.push({
        sx: x + Math.cos(ang) * dist, sy: y + Math.sin(ang) * dist, tx: x + (r() - 0.5) * 1.2, ty: y + (r() - 0.5) * 1.2,
        d: L.at + (x / W) * 0.35 + r() * 0.12, vx: (ex / len) * (300 + r() * 900) + (r() - 0.5) * 300, vy: (ey / len) * (200 + r() * 700) - 120 - r() * 200,
        r: 0.9 + r() * 0.9, warm: r() < 0.12, li,
      });
    }
  });
}
// cada linha: quando as partículas chegam, o texto assenta nítido; na explosão volta a ser pó
const solidK = (li: number, t: number) => (t >= EXPLODE ? 0 : ease(span(t, LINES[li].at + 0.95, LINES[li].at + 1.35)));
function drawFx(t: number) {
  fx.clearRect(0, 0, W, H);
  if (t > EXPLODE + 2.2) return;
  fx.textAlign = 'center'; fx.textBaseline = 'middle'; fx.font = '700 112px "Bricolage Grotesque"';
  LINES.forEach((L, li) => {
    const k = solidK(li, t);
    if (k <= 0) return;
    fx.fillStyle = `rgba(244,240,232,${k})`;
    fx.fillText(L.text, W / 2, L.y);
  });
  fx.globalCompositeOperation = 'lighter';
  for (const p of DOTS) {
    const k = out(span(t, p.d - 0.05, p.d + 0.75));
    if (k <= 0) continue;
    let x = p.sx + (p.tx - p.sx) * k, y = p.sy + (p.ty - p.sy) * k;
    let a = k * (1 - solidK(p.li, t));
    if (t > EXPLODE) {
      const e = t - EXPLODE;
      x = p.tx + p.vx * e * 0.9; y = p.ty + p.vy * e * 0.9 + 420 * e * e;
      a = clamp(1 - e / 1.8);
    } else if (k >= 1) { x += Math.sin(t * 3 + p.tx * 0.05) * 0.5; y += Math.cos(t * 2.6 + p.ty * 0.05) * 0.5; }
    fx.fillStyle = p.warm ? `rgba(255,198,140,${a})` : `rgba(242,238,230,${a})`;
    fx.fillRect(x - p.r / 2, y - p.r / 2, p.r, p.r);
  }
  fx.globalCompositeOperation = 'source-over';
}

// ── o clipe (abertura e fim) ──
function drawClip(t: number) {
  const a1 = 4.9, endA = 55.4;
  clip.clearRect(0, 0, W, H);
  let local = -1, x = 0, sc = 1, alpha = 1;
  if (t >= a1 && t < 15.8) {
    local = (t - a1) * 1000;
    // depois de formado, desliza para a esquerda para dar lugar ao nome
    const k = ease(span(t, 9.0, 10.4));
    x = -360 * k; sc = 1 - 0.18 * k;
    alpha = 1 - span(t, 14.6, 15.6);
    // no fim do título o clipe "salta" para a câmara (zoom) antes dos vídeos
    const z = ease(span(t, 14.2, 15.6)); sc *= 1 + z * 2.6;
  } else if (t >= endA) {
    local = (t - endA) * 1000;
    const k = ease(span(t, 58.6, 59.8)); x = 0; sc = 1 - 0.12 * k;
    alpha = 1 - span(t, 61.2, 62);
  }
  clipCanvas.style.opacity = String(alpha);
  clipCanvas.style.transform = `translate(${x}px, ${t >= endA ? -60 : 0}px) scale(${sc})`;
  if (local < 0) return;
  const gaze = { x: Math.sin(t * 0.9) * 0.5 + (t > 9 && t < 15 ? 0.7 : 0), y: 0.1 + Math.sin(t * 0.7) * 0.2 };
  renderIntro(clip, W, H, local, { frac: t >= endA ? 0.4 : 0.5, cy: 0.5, seed: t >= endA ? 9 : 7, maxH: 560, glow: 1.2 }, gaze);
}

// ── títulos ──
function drawTitles(t: number) {
  const ti = $('title');
  const k = out(span(t, 9.7, 10.9)), o = 1 - span(t, 14.2, 14.9);
  ti.style.opacity = String(k * o);
  ti.style.transform = `translate(${(1 - k) * 60 + 150}px, -50%)`;
  const e = $('end');
  const ke = out(span(t, 58.8, 59.9)), oe = 1 - span(t, 61.3, 62);
  e.style.opacity = String(ke * oe);
  e.style.transform = `translate(-50%, ${(1 - ke) * 30}px)`;
  // flash suave que fecha a abertura e mergulha nos vídeos
  const f = $('fade');
  const fl = Math.max(span(t, 15.0, 15.55) * (1 - span(t, 15.55, 16.4)), span(t, 61.4, 62));
  f.style.opacity = String(fl);
  f.style.background = t > 60 ? '#000' : '#05070f';
}

// ── cartões de vídeo ──
function drawCards(t: number) {
  for (const s of SCENES) {
    const card = $(`card-${s.id}`), cap = $(`cap-${s.id}`);
    const inK = outExpo(span(t, s.a, s.a + 0.9));
    const outK = ease(span(t, s.b - 0.55, s.b));
    const vis = t >= s.a - 0.05 && t <= s.b + 0.05;
    card.style.display = cap.style.display = vis ? '' : 'none';
    if (!vis) continue;
    const p = span(t, s.a, s.b);
    if (s.phone) {
      card.style.transform = `translate(${1180 + (1 - inK) * 500 - outK * 700}px, ${110 + (1 - inK) * 80}px) rotate(${4 - p * 5 - outK * 10}deg) scale(${1 + p * 0.04})`;
    } else {
      const ry = -16 + p * 12 + (1 - inK) * -28 + outK * 24;
      const tx = 760 + (1 - inK) * 900 - outK * 1400;
      card.style.transform = `translate(${tx}px, 150px) perspective(2200px) rotateY(${ry}deg) rotateX(${4 - p * 3}deg) scale(${0.98 + p * 0.06})`;
    }
    card.style.opacity = String(clamp(inK * 1.4) * (1 - outK));
    const v = vids[s.id];
    if (!s.phone) { v.style.transformOrigin = s.origin || '50% 50%'; v.style.transform = `scale(${1 + ease(p) * (s.zoom || 0.1)})`; }
    card.style.setProperty('--tint', s.tint);
    cap.style.opacity = String(out(span(t, s.a + 0.25, s.a + 1.0)) * (1 - span(t, s.b - 0.5, s.b - 0.1)));
    cap.style.transform = `translate(150px, ${-50 + (1 - out(span(t, s.a + 0.25, s.a + 1.1))) * 40}px)`;
  }
}

// ── um fotograma ──
async function seekAll(t: number) {
  const waits: Promise<void>[] = [];
  for (const s of SCENES) {
    if (t < s.a - 0.05 || t > s.b + 0.05) continue;
    const v = vids[s.id];
    const want = Math.min(Math.max(0, (t - s.a) * (s.speed || 1) + (s.off ?? 0.6)), Math.max(0, (v.duration || 1) - 0.05));
    if (Math.abs(v.currentTime - want) < 0.001) continue;
    waits.push(new Promise((ok) => { const done = () => { v.removeEventListener('seeked', done); ok(); }; v.addEventListener('seeked', done); v.currentTime = want; setTimeout(ok, 1500); }));
  }
  await Promise.all(waits);
}
function paint(t: number) { drawBg(t); drawFx(t); drawClip(t); drawTitles(t); drawCards(t); }

declare global { interface Window { __frame: (t: number, raf?: boolean) => Promise<boolean>; __ready: Promise<boolean>; __duration: number } }
window.__duration = DURATION;
window.__ready = (async () => {
  await document.fonts.load('700 112px "Bricolage Grotesque"');
  await document.fonts.ready;
  buildDots();
  await Promise.all(Object.values(vids).map((v) => (v.readyState >= 1 ? Promise.resolve() : new Promise<void>((ok) => { v.addEventListener('loadedmetadata', () => ok(), { once: true }); v.addEventListener('error', () => ok(), { once: true }); }))));
  return true;
})();
window.__frame = async (t: number, raf = true) => {
  await window.__ready;
  await seekAll(t);
  paint(t);
  if (raf) await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return true;
};

// vista em tempo real (abrir trailer.html no navegador); ?t=12 começa aos 12 s
if (!new URLSearchParams(location.search).has('record')) {
  void window.__ready.then(() => {
    const start = performance.now() - (Number(new URLSearchParams(location.search).get('t')) || 0) * 1000;
    for (const v of Object.values(vids)) v.muted = true;
    const loop = async () => {
      const t = ((performance.now() - start) / 1000) % DURATION;
      await seekAll(t);
      paint(t);
      requestAnimationFrame(() => void loop());
    };
    void loop();
  });
}
