// O trailer do Clipy, "A Edição Bronze" (guião em docs/TRAILER.md). Tudo é função do tempo:
// scripts/render-trailer.mjs chama window.__frame(t) para cada fotograma; aberto no
// navegador corre em tempo real (?t=20 começa aos 20 s).
import '../../brand/tokens.css';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import './trailer.css';
import '../../android/app/src/main/assets/intro.js';

const W = 1920, H = 1080;
export const DURATION = 76;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (t: number) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const out = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const inOut = (t: number, a: number, b: number, fi = 0.8, fo = 0.6) => out(span(t, a, a + fi)) * (1 - ease(span(t, b - fo, b)));
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

type Intro = { render: (t: number) => void; stop: () => void };
const ClipyIntro = (window as unknown as { ClipyIntro: { mount: (c: HTMLCanvasElement, o: object) => Intro } }).ClipyIntro;

// ── palco ──
const stage = document.getElementById('stage')!;
stage.innerHTML = `
  <canvas id="bg" width="${W}" height="${H}"></canvas>
  <div id="paper"></div>
  <canvas id="clipA" class="clipc"></canvas>
  <canvas id="clipB" class="clipc"></canvas>
  <div id="words"></div>
  <div id="name" class="name">clipy</div>
  <div id="wins"></div>
  <div id="caps"></div>
  <div id="ptitle" class="ptitle">Tudo no teu <em>computador.</em></div>
  <div id="stats" class="stats"><div><b data-to="0">0</b><span>contas para criar</span></div><div><b data-to="0">0</b><span>servidores pelo meio</span></div><div><b data-to="100">0</b><span>% no teu computador</span></div></div>
  <div id="end" class="end"><b>Clipy</b><span>Agentes que <em>ficam contigo.</em></span><small>Grátis · Windows, Mac e Android</small><i>duartepxto.github.io/clipy-site</i></div>
  <div id="vignette"></div>
  <div id="fade"></div>`;
const $ = (id: string) => document.getElementById(id)!;
const bg = ($('bg') as HTMLCanvasElement).getContext('2d')!;

// os dois Clipys: o da abertura (7–15 s) e o do fim (65–76 s), em tempo exato
const introA = ClipyIntro.mount($('clipA') as HTMLCanvasElement, { manual: true, frac: 0.42, cy: 0.44, lookAt: (t: number) => ({ x: Math.sin(t * 0.9) * 0.6, y: 0.1 }) });
const introB = ClipyIntro.mount($('clipB') as HTMLCanvasElement, { manual: true, frac: 0.36, cy: 0.36, lookAt: (t: number) => ({ x: t < 4 ? 0 : Math.sin(t * 0.8) * 0.4, y: 0.25 }) });

// ── 1 · frases soltas ──
const WORDS = [
  { text: 'dez chats.', x: 520, y: 380, a: 0.6, b: 3.4, size: 96 },
  { text: 'dez separadores.', x: 1120, y: 560, a: 2.4, b: 5.2, size: 96 },
  { text: 'nenhum sabe do outro.', x: 960, y: 760, a: 4.2, b: 7.2, size: 110 },
];
$('words').innerHTML = WORDS.map((w, i) => `<span id="w${i}" style="left:${w.x}px;top:${w.y}px;font-size:${w.size}px">${w.text}</span>`).join('');

// ── cenas com gravações reais da app ──
interface Scene { id: string; src: string; a: number; b: number; n: string; title: string; em: string; sub: string; phone?: boolean; speed?: number; off?: number; zoom?: number; origin?: string }
const SCENES: Scene[] = [
  { id: 'map', src: './media/map.mp4', a: 15, b: 24, n: 'I', title: 'Uma equipa,', em: 'à tua volta.', sub: 'Claude Code e OpenCode, no teu computador, com as tuas contas.', speed: 1.1, off: 1.2, zoom: 0.12, origin: '50% 45%' },
  { id: 'chat', src: './media/chat.mp4', a: 24, b: 32, n: 'II', title: 'Tu pedes.', em: 'Eles fazem.', sub: 'Cada passo à vista. Aprovas o que importa.', speed: 1.8, off: 2.5, zoom: 0.22, origin: '85% 50%' },
  { id: 'revolver', src: './media/revolver.mp4', a: 32, b: 35.8, n: 'III', title: 'O palco', em: 'inteiro.', sub: 'Ficheiros, comandos, browser, um Android.', speed: 1.1, off: 0.6, zoom: 0.18, origin: '30% 55%' },
  { id: 'tools', src: './media/tools.mp4', a: 35.6, b: 39.2, n: 'III', title: 'O palco', em: 'inteiro.', sub: 'Ficheiros, comandos, browser, um Android.', speed: 1.2, off: 0.6, zoom: 0.06 },
  { id: 'handoff', src: './media/handoff.mp4', a: 39, b: 42.8, n: 'IV', title: 'Falam', em: 'entre si.', sub: 'E mostram-te o que fizeram.', speed: 1.6, off: 1.5, zoom: 0.14, origin: '50% 40%' },
  { id: 'show', src: './media/show.mp4', a: 42.6, b: 46.4, n: 'IV', title: 'Falam', em: 'entre si.', sub: 'E mostram-te o que fizeram.', speed: 1.1, off: 5, zoom: 0.1 },
  { id: 'phone', src: './media/trailer-phone.mp4', a: 46, b: 58.2, n: 'V', title: 'No', em: 'bolso.', sub: 'Liga-te com um código. A mesma equipa, contigo.', phone: true, speed: 3.4, off: 12 },
];
const wins = $('wins'), caps = $('caps');
const vids: Record<string, HTMLVideoElement> = {};
for (const s of SCENES) {
  const card = document.createElement('div');
  card.className = s.phone ? 'win phone' : 'win';
  card.id = `win-${s.id}`;
  if (!s.phone) card.innerHTML = '<div class="bar"><i></i><i></i><i></i></div>';
  const v = document.createElement('video');
  v.src = s.src; v.muted = true; v.preload = 'auto'; v.playsInline = true;
  card.append(v);
  wins.append(card);
  vids[s.id] = v;
  if (!caps.querySelector(`[data-n="${s.n}"]`)) {
    const cap = document.createElement('div');
    cap.className = 'cap'; cap.dataset.n = s.n;
    cap.innerHTML = `<span class="n">${s.n}</span><h2>${s.title}<br><em>${s.em}</em></h2><p>${s.sub}</p>`;
    caps.append(cap);
  }
}
// cada legenda dura o seu capítulo (que pode ter mais de uma gravação)
const CAPS = [...new Set(SCENES.map((s) => s.n))].map((n) => {
  const ss = SCENES.filter((s) => s.n === n);
  return { n, a: ss[0].a, b: ss[ss.length - 1].b, el: caps.querySelector(`[data-n="${n}"]`) as HTMLElement, phone: !!ss[0].phone };
});

// ── fundo: noite com pó dourado, e um foco de luz ──
const R = rng(7);
const DUST = Array.from({ length: 220 }, () => ({ x: R() * W, y: R() * H, r: 0.5 + R() * 1.6, ph: R() * 6.28, sp: 0.4 + R() * 1.1, d: 0.2 + R() * 0.8 }));
function drawBg(t: number) {
  const g = bg.createRadialGradient(W / 2, H * 0.35, 0, W / 2, H * 0.35, H * 1.2);
  g.addColorStop(0, '#1a130c'); g.addColorStop(0.55, '#0b0907'); g.addColorStop(1, '#050403');
  bg.fillStyle = g; bg.fillRect(0, 0, W, H);
  for (const s of DUST) {
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
    const y = (s.y - t * 9 * s.d + H) % H;
    bg.fillStyle = `rgba(246,196,138,${0.42 * tw * s.d})`;
    bg.beginPath(); bg.arc(s.x + Math.sin(t * 0.3 + s.ph) * 10, y, s.r, 0, 6.283); bg.fill();
  }
  // nas cenas da app, uma luz quente atrás da janela
  const glow = inOut(t, 15, 58.4, 1.2, 1);
  if (glow > 0) {
    const gg = bg.createRadialGradient(1180, 560, 0, 1180, 560, 900);
    gg.addColorStop(0, `rgba(214,138,78,${0.16 * glow})`); gg.addColorStop(1, 'rgba(0,0,0,0)');
    bg.fillStyle = gg; bg.fillRect(0, 0, W, H);
  }
}

// ── um fotograma ──
function paint(t: number) {
  drawBg(t);

  // 1 · frases
  WORDS.forEach((w, i) => {
    const el = $(`w${i}`);
    const k = inOut(t, w.a, w.b, 0.9, 0.8);
    el.style.opacity = String(k * 0.92);
    el.style.transform = `translate(-50%, -50%) translateY(${(1 - out(span(t, w.a, w.a + 1.2))) * 26}px)`;
    el.style.filter = `blur(${(1 - k) * 8}px)`;
  });

  // 2 · o Clipy forma-se; o nome aparece; depois sai para dar lugar à app
  const aOn = t >= 6.6 && t < 15.5;
  $('clipA').style.display = aOn ? '' : 'none';
  if (aOn) {
    introA.render(Math.max(0, t - 7));
    const leave = ease(span(t, 13.6, 15.2));
    $('clipA').style.opacity = String(out(span(t, 6.6, 7.4)) * (1 - leave));
    $('clipA').style.transform = `scale(${1 - leave * 0.25}) translateY(${-leave * 60}px)`;
  }
  const nk = inOut(t, 10.9, 15, 1.1, 0.9);
  $('name').style.opacity = String(nk);
  $('name').style.transform = `translate(-50%, 0) translateY(${(1 - out(span(t, 10.9, 12))) * 20}px)`;
  $('name').style.letterSpacing = `${-0.04 + (1 - out(span(t, 10.9, 12.4))) * 0.2}em`;

  // 3–7 · as janelas da app
  for (const s of SCENES) {
    const card = $(`win-${s.id}`);
    const vis = t >= s.a - 0.05 && t <= s.b + 0.05;
    card.style.display = vis ? '' : 'none';
    if (!vis) continue;
    const p = span(t, s.a, s.b);
    const inK = out(span(t, s.a, s.a + 1)), outK = ease(span(t, s.b - 0.6, s.b));
    if (s.phone) {
      card.style.transform = `translate(${1220 + (1 - inK) * 360 - outK * 300}px, ${84 + (1 - inK) * 60}px) rotate(${5 - p * 9}deg) scale(${0.98 + p * 0.04})`;
    } else {
      const rx = (1 - inK) * 14, ry = -9 + p * 7;
      card.style.transform = `translate(${700 - outK * 120}px, ${190 + (1 - inK) * 70}px) perspective(2400px) rotateX(${rx}deg) rotateY(${ry}deg) scale(${0.96 + p * 0.05})`;
      const v = vids[s.id];
      v.style.transformOrigin = s.origin || '50% 50%';
      v.style.transform = `scale(${1 + ease(p) * (s.zoom || 0.08)})`;
    }
    card.style.opacity = String(clamp(inK * 1.3) * (1 - outK));
  }
  for (const c of CAPS) {
    const k = inOut(t, c.a + 0.2, c.b, 0.9, 0.6);
    c.el.style.opacity = String(k);
    c.el.style.transform = `translateY(${(1 - out(span(t, c.a + 0.2, c.a + 1.2))) * 36}px)`;
    c.el.querySelectorAll<HTMLElement>('h2, p, .n').forEach((e, i) => { e.style.opacity = String(out(span(t, c.a + 0.25 + i * 0.18, c.a + 1.1 + i * 0.18))); });
  }

  // 8 · papel: tudo no teu computador
  const pk = inOut(t, 58, 65.4, 0.7, 0.7);
  $('paper').style.opacity = String(pk);
  const tk = inOut(t, 58.2, 65.2, 0.9, 0.6);
  $('ptitle').style.opacity = String(tk);
  $('ptitle').style.transform = `translateY(${(1 - out(span(t, 58.2, 59.3))) * 30}px)`;
  const sk = inOut(t, 58.6, 65.2, 0.9, 0.6);
  $('stats').style.opacity = String(sk);
  $('stats').querySelectorAll<HTMLElement>('b').forEach((b, i) => {
    const to = Number(b.dataset.to);
    b.textContent = String(Math.round(to * out(span(t, 59 + i * 0.35, 60.6 + i * 0.35))));
    (b.parentElement as HTMLElement).style.transform = `translateY(${(1 - out(span(t, 58.6 + i * 0.2, 59.8 + i * 0.2))) * 50}px)`;
  });

  // 9 · o fim: o Clipy volta, com o nome e o endereço
  const bOn = t >= 64.6;
  $('clipB').style.display = bOn ? '' : 'none';
  if (bOn) { introB.render(Math.max(0, t - 65)); $('clipB').style.opacity = String(out(span(t, 64.6, 65.4))); }
  const ek = out(span(t, 68.2, 69.6));
  $('end').style.opacity = String(ek);
  $('end').style.transform = `translate(-50%, 0) translateY(${(1 - ek) * 24}px)`;
  $('end').querySelectorAll<HTMLElement>('span, small, i').forEach((e, i) => { e.style.opacity = String(out(span(t, 69 + i * 0.45, 70 + i * 0.45))); });

  // fim: apaga-se a luz
  $('fade').style.opacity = String(Math.max(1 - out(span(t, 0, 0.8)), ease(span(t, 74.4, 76))));
}

// ── vídeos no tempo certo ──
async function seekAll(t: number) {
  const waits: Promise<void>[] = [];
  for (const s of SCENES) {
    if (t < s.a - 0.05 || t > s.b + 0.05) continue;
    const v = vids[s.id];
    const want = Math.min(Math.max(0, (t - s.a) * (s.speed || 1) + (s.off ?? 0.5)), Math.max(0, (v.duration || 1) - 0.05));
    if (Math.abs(v.currentTime - want) < 0.001) continue;
    waits.push(new Promise((ok) => { const done = () => { v.removeEventListener('seeked', done); ok(); }; v.addEventListener('seeked', done); v.currentTime = want; setTimeout(ok, 1500); }));
  }
  await Promise.all(waits);
}

declare global { interface Window { __frame: (t: number, raf?: boolean) => Promise<boolean>; __ready: Promise<boolean>; __duration: number } }
window.__duration = DURATION;
window.__ready = (async () => {
  await Promise.all([document.fonts.load('800 120px "Bricolage Grotesque"'), document.fonts.load('italic 400 120px "Instrument Serif"'), document.fonts.load('400 30px "Instrument Serif"')]);
  await document.fonts.ready;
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

if (!new URLSearchParams(location.search).has('record')) {
  void window.__ready.then(() => {
    const start = performance.now() - (Number(new URLSearchParams(location.search).get('t')) || 0) * 1000;
    const loop = async () => { const t = ((performance.now() - start) / 1000) % DURATION; await seekAll(t); paint(t); requestAnimationFrame(() => void loop()); };
    void loop();
  });
}
