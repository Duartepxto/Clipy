import '../../brand/tokens.css';
import '../../app/src/themes.css';
import './style.css';
import '../../android/app/src/main/assets/intro.js';
import { mountAgent } from '../../brand/mascot/clipy-particles.js';

// ?og: tudo no estado final (para a imagem de partilha)
const og = location.search.includes('og');
if (og) document.body.classList.add('og');
const reduce = og || matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll(s)] as T[];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ── o clipe em SVG (o mesmo desenho dos ícones): para a marca e para o clipe que passeia ──
const CLIP = 'M -10 130 L -10 0 A 10 10 0 0 1 10 0 L 10 175 A 23 23 0 0 1 -36 175 L -36 0 A 36 36 0 0 1 36 0 L 36 120';
let uid = 0;
function clipSvg(eyes: boolean) {
  const id = `m${uid++}`;
  return `<svg viewBox="-55 -55 110 270" aria-hidden="true"><defs><linearGradient id="${id}" x1="-40" y1="0" x2="40" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#a8702a"/><stop offset=".38" stop-color="#fff1cf"/><stop offset=".55" stop-color="#f2c46e"/><stop offset="1" stop-color="#9a6526"/></linearGradient></defs>
  <path d="${CLIP}" fill="none" stroke="url(#${id})" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${CLIP}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" transform="translate(-2.5 -1.5)"/>
  ${eyes ? '<g class="eyes"><g class="eye" style="--x:-23px"><ellipse cx="-23" cy="12" rx="6.4" ry="8.8" fill="#fffaf0"/><circle class="pupil" cx="-23" cy="13.5" r="3.6" fill="#16130e"/></g><g class="eye" style="--x:23px"><ellipse cx="23" cy="12" rx="6.4" ry="8.8" fill="#fffaf0"/><circle class="pupil" cx="23" cy="13.5" r="3.6" fill="#16130e"/></g></g>' : ''}</svg>`;
}
$$('[data-clip="mark"]').forEach((e) => { e.innerHTML = clipSvg(false); });

// ── herói: o clipe forma-se; a luz segue o rato; o título entra letra a letra e troca o fim ──
(window as unknown as { ClipyIntro: { mount: (c: HTMLCanvasElement, o: object) => unknown } }).ClipyIntro.mount($<HTMLCanvasElement>('#hero-clip'), { frac: 0.9, cy: 0.5, maxH: 420, still: reduce });
const hero = $('.hero');
hero.addEventListener('pointermove', (e) => {
  const r = hero.getBoundingClientRect();
  hero.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
  hero.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
});

/** Parte um texto em letras (ou palavras) dentro de spans, para animar em cascata. */
function split(el: HTMLElement, by: 'char' | 'word', step = 0.028, base = 0) {
  const text = el.textContent || '';
  el.setAttribute('aria-label', text);
  el.textContent = '';
  const parts = by === 'char' ? [...text] : text.split(/(\s+)/);
  let i = 0;
  for (const p of parts) {
    if (/^\s+$/.test(p)) { el.append(document.createTextNode(p)); continue; }
    const s = document.createElement('span');
    s.className = by === 'char' ? 'ch' : 'w';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = p;
    s.style.setProperty('--d', `${(base + i++ * step).toFixed(3)}s`);
    el.append(s);
  }
  return el;
}
$$('.kinetic .line:not(.swap)').forEach((l) => split(l, 'char', 0.035, 1.6));
const swapEl = $('#swap');
const swapWords = ['ficam contigo.', 'trabalham por ti.', 'mostram o que fazem.', 'pedem antes de mexer.'];
function setSwap(text: string, base = 0) {
  const em = document.createElement('em');
  em.textContent = text;
  split(em, 'char', 0.03, base);
  swapEl.replaceChildren(em);
}
setSwap(swapWords[0], 2.0);
if (!reduce) {
  let wi = 0;
  setInterval(() => {
    const old = swapEl.querySelector('em');
    old?.classList.add('leave');
    setTimeout(() => { wi = (wi + 1) % swapWords.length; setSwap(swapWords[wi]); }, 380);
  }, 3600);
}

// ── barra de cima ──
const nav = $('#nav');
const onScroll = () => nav.classList.toggle('solid', scrollY > 24);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

// ── títulos e rótulos: palavras sobem em cascata; os rótulos "decifram-se" ──
$$('.split').forEach((h) => split(h, 'word', 0.06));
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#*+';
function scramble(el: HTMLElement) {
  const final = el.dataset.text || el.textContent || '';
  el.dataset.text = final;
  if (reduce) return;
  let f = 0;
  const total = 18;
  const tick = () => {
    f++;
    el.textContent = [...final].map((c, i) => (c === ' ' || i < (f / total) * final.length ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join('');
    if (f < total) requestAnimationFrame(tick); else el.textContent = final;
  };
  tick();
}
const reveal = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) {
    e.target.classList.add('in');
    e.target.querySelectorAll<HTMLElement>('[data-scramble]').forEach(scramble);
    reveal.unobserve(e.target);
  }
}, { threshold: 0.2 });
$$('.chapter, .faces-sec, .phone-sec, .themes-sec, .trust, .cinema').forEach((c) => reveal.observe(c));

// ── vídeos reais da app: só carregam e tocam quando estão à vista ──
const vio = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const v = e.target as HTMLVideoElement;
    if (e.isIntersecting) {
      if (!v.src) { v.src = v.dataset.src!; v.load(); }
      if (!reduce || v.id === 'cinema-video') void v.play().catch(() => undefined);
    } else v.pause();
  }
}, { rootMargin: '200px 0px', threshold: 0.15 });
$$<HTMLVideoElement>('video[data-src]').forEach((v) => vio.observe(v));

// ── scroll: janelas inclinam-se, faixas correm com a velocidade, o trailer cresce ──
const windows = $$('.chapter .window, .themes-sec .window');
const rows = $$('.ticker-row');
const cinema = $('#trailer'), frame = $('#cinema');
let lastY = scrollY, vel = 0, offset = 0, ticking = false;
function onFrame() {
  ticking = false;
  const vh = innerHeight;
  for (const w of windows) {
    const r = w.getBoundingClientRect();
    const p = clamp((r.top + r.height / 2 - vh / 2) / vh, -1, 1);
    const flip = w.closest('.flip') ? -1 : 1;
    w.style.setProperty('--rx', `${(p * 8).toFixed(2)}deg`);
    w.style.setProperty('--ry', `${(-p * 11 * flip).toFixed(2)}deg`);
    w.style.setProperty('--sc', `${(1 - Math.abs(p) * 0.08).toFixed(3)}`);
  }
  // o trailer: de uma janela pequena e inclinada até ao ecrã quase inteiro
  const cr = cinema.getBoundingClientRect();
  const prog = clamp(-cr.top / Math.max(1, cr.height - vh), 0, 1);
  const g = 1 - Math.pow(1 - clamp(prog / 0.6, 0, 1), 3);
  frame.style.setProperty('--g', g.toFixed(4));
  cinema.style.setProperty('--g', g.toFixed(4));
}
function loop() {
  const y = scrollY;
  vel = vel * 0.88 + (y - lastY) * 0.12;
  lastY = y;
  offset += 0.6 + Math.abs(vel) * 0.35;
  rows.forEach((r) => {
    const dir = Number(r.dataset.speed || 1);
    const w = r.scrollWidth / 2;
    r.style.transform = `translateX(${-((offset * dir) % w + (dir < 0 ? -w : 0))}px) skewX(${clamp(-vel * 0.25, -12, 12)}deg)`;
  });
  requestAnimationFrame(loop);
}
rows.forEach((r) => { r.innerHTML += r.innerHTML; });
if (!reduce) { addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onFrame); } }, { passive: true }); requestAnimationFrame(loop); }
onFrame();

// som do trailer
const cv = $<HTMLVideoElement>('#cinema-video');
const sound = $('#cinema-sound');
sound.addEventListener('click', () => {
  cv.muted = !cv.muted;
  sound.setAttribute('aria-pressed', String(!cv.muted));
  if (!cv.muted) { cv.currentTime = 0; void cv.play(); }
});

// ── as caras: personagens vivas, toca para mudar o estado ──
const FACES: { shape: string; color: string; state: string; label: string }[] = [
  { shape: 'clip', color: '#e6e8eb', state: 'idle', label: 'livre' },
  { shape: 'laptop', color: '#ff8a5c', state: 'work', label: 'a trabalhar' },
  { shape: 'lens', color: '#7db4ff', state: 'talk', label: 'a responder' },
  { shape: 'braces', color: '#ff8a94', state: 'ask', label: 'precisa de ti' },
  { shape: 'doc', color: '#7cf0c8', state: 'sleep', label: 'a dormir' },
  { shape: 'mail', color: '#c6e86b', state: 'happy', label: 'terminou' },
  { shape: 'globe', color: '#ffb04d', state: 'stalled', label: 'parado' },
];
const STATES = FACES.map((f) => [f.state, f.label]);
const facesEl = $('#faces');
for (const f of FACES) {
  const b = document.createElement('button');
  b.className = 'face';
  b.type = 'button';
  const canvas = document.createElement('canvas');
  const lab = document.createElement('span');
  lab.textContent = f.label;
  b.append(canvas, lab);
  facesEl.append(b);
  const a = mountAgent(canvas, { shape: f.shape, color: f.color, state: f.state, size: innerWidth < 640 ? 84 : 112, paused: reduce });
  let i = STATES.findIndex(([s]) => s === f.state);
  b.setAttribute('aria-label', `Personagem ${f.label}. Toca para mudar.`);
  b.addEventListener('click', () => {
    i = (i + 1) % STATES.length;
    a.set({ state: STATES[i][0], kick: performance.now() });
    lab.textContent = STATES[i][1];
  });
}

// ── céus: mudar o tema da página ──
const sw = $$<HTMLButtonElement>('.swatches button');
for (const b of sw) b.addEventListener('click', () => {
  document.body.dataset.theme = b.dataset.theme!;
  sw.forEach((x) => x.setAttribute('aria-checked', String(x === b)));
});

// ── transferir: mostra primeiro o sistema de quem visita ──
if (/Mac/.test(navigator.platform) || /Mac OS/.test(navigator.userAgent)) $$('.cta').forEach((c) => { const m = c.querySelector('[data-dl="mac"]'); if (m) { m.classList.add('primary'); c.querySelector('[data-dl="win"]')?.classList.remove('primary'); c.prepend(m); } });

// ── o Clipy anda pelo site: passeia no fundo, espreita das margens e fala contigo ──
const buddy = $('#buddy'), body = buddy.querySelector('.buddy-body') as HTMLElement, say = $('#buddy-say');
body.innerHTML = clipSvg(true);
const LINES = [
  'Olá! Ando por aqui.', 'Já viste o revólver?', 'Estas gravações são da app a sério.', 'Psst… há um trailer mais abaixo.',
  'Os teus dados ficam contigo. Prometo.', 'Carrega em Transferir, vá.', 'Eu seguro as tuas coisas todas.', 'Toca-me outra vez!',
];
let busy = false, lineI = 0;
const sayIt = (text: string, ms = 2400) => {
  say.textContent = text;
  say.classList.add('on');
  setTimeout(() => say.classList.remove('on'), ms);
};
const anim = (keyframes: Keyframe[], opts: KeyframeAnimationOptions) => buddy.animate(keyframes, { fill: 'forwards', ...opts }).finished;
async function walk() {
  // atravessa o fundo do ecrã aos saltinhos
  const fromLeft = Math.random() < 0.5, W = innerWidth, y = innerHeight - 118;
  const x0 = fromLeft ? -90 : W + 20, x1 = fromLeft ? W + 20 : -90, steps = 16;
  const k: Keyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, hop = Math.abs(Math.sin(t * Math.PI * 7)) * 26;
    k.push({ transform: `translate(${x0 + (x1 - x0) * t}px, ${y - hop}px) rotate(${(fromLeft ? 1 : -1) * (8 + Math.sin(t * Math.PI * 7) * 10)}deg)` });
  }
  buddy.classList.add('show');
  body.style.scale = fromLeft ? '1 1' : '-1 1';
  setTimeout(() => sayIt(LINES[lineI++ % LINES.length]), 1600);
  await anim(k, { duration: 6400, easing: 'linear' });
  buddy.classList.remove('show');
  body.style.scale = '';
}
async function peek() {
  // espreita da margem direita, a meio do ecrã, diz qualquer coisa e volta a esconder-se
  const W = innerWidth, y = innerHeight * (0.35 + Math.random() * 0.3);
  buddy.classList.add('show', 'peek');
  await anim([{ transform: `translate(${W + 10}px, ${y}px) rotate(-70deg)` }, { transform: `translate(${W - 74}px, ${y}px) rotate(-28deg)` }], { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' });
  sayIt(LINES[lineI++ % LINES.length]);
  await new Promise((r) => setTimeout(r, 2600));
  await anim([{ transform: `translate(${W - 74}px, ${y}px) rotate(-28deg)` }, { transform: `translate(${W + 10}px, ${y}px) rotate(-70deg)` }], { duration: 500, easing: 'cubic-bezier(.4,0,1,1)' });
  buddy.classList.remove('show', 'peek');
}
async function fall() {
  // cai do topo, ressalta e sai a correr
  const W = innerWidth, x = W * (0.15 + Math.random() * 0.7), yb = innerHeight - 118;
  buddy.classList.add('show');
  await anim([
    { transform: `translate(${x}px, -260px) rotate(-30deg)`, easing: 'cubic-bezier(.5,0,1,1)' },
    { transform: `translate(${x}px, ${yb}px) rotate(10deg)`, offset: 0.45, easing: 'cubic-bezier(0,0,.3,1)' },
    { transform: `translate(${x + 40}px, ${yb - 70}px) rotate(-8deg)`, offset: 0.62, easing: 'cubic-bezier(.5,0,1,1)' },
    { transform: `translate(${x + 70}px, ${yb}px) rotate(4deg)`, offset: 0.75 },
    { transform: `translate(${W + 40}px, ${yb - 10}px) rotate(18deg)` },
  ], { duration: 3600 });
  buddy.classList.remove('show');
}
async function wander() {
  if (busy || document.hidden || scrollY > document.body.scrollHeight - innerHeight * 1.6) return;
  busy = true;
  try { await [walk, peek, fall][Math.floor(Math.random() * 3)](); } finally { busy = false; }
}
if (!reduce) {
  setTimeout(() => { void wander(); setInterval(() => { if (Math.random() < 0.7) void wander(); }, 14000); }, 5200);
  // os olhos seguem o rato
  addEventListener('pointermove', (e) => {
    const r = body.getBoundingClientRect();
    const dx = clamp((e.clientX - (r.left + r.width / 2)) / 300, -1, 1), dy = clamp((e.clientY - (r.top + r.height / 3)) / 300, -1, 1);
    body.style.setProperty('--px', `${dx * 2.6}px`); body.style.setProperty('--py', `${dy * 2.6}px`);
  }, { passive: true });
  // tocar-lhe: dá um salto e diz alguma coisa
  body.addEventListener('click', () => { body.classList.remove('boing'); void body.offsetWidth; body.classList.add('boing'); sayIt(LINES[lineI++ % LINES.length], 1800); });
}
