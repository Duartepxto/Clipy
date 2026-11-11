import '../../brand/tokens.css';
import '../../app/src/themes.css';
import './style.css';
import { createIntro } from '../../brand/mascot/clip-wire.js';
import { mountAgent } from '../../brand/mascot/clipy-particles.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── herói: o clipe forma-se e segue o rato ──
const hero = document.getElementById('hero-clip') as HTMLCanvasElement;
createIntro(hero, { frac: 0.94, cy: 0.5, maxH: 440, still: reduce });

// o clipe do fim só arranca quando chega ao ecrã
const end = document.getElementById('end-clip') as HTMLCanvasElement;
let endOn = false;
new IntersectionObserver((e) => { if (e[0].isIntersecting && !endOn) { endOn = true; createIntro(end, { frac: 0.8, cy: 0.5, maxH: 230, still: reduce }); } }, { threshold: 0.3 }).observe(end);

// ── barra de cima: ganha fundo quando se desce ──
const nav = document.getElementById('nav')!;
const onScroll = () => nav.classList.toggle('solid', scrollY > 24);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

// ── vídeos reais da app: só carregam e tocam quando estão à vista ──
const vids = [...document.querySelectorAll<HTMLVideoElement>('video[data-src]')];
const vio = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const v = e.target as HTMLVideoElement;
    if (e.isIntersecting) {
      if (!v.src) { v.src = v.dataset.src!; v.load(); }
      if (!reduce) void v.play().catch(() => undefined);
    } else v.pause();
  }
}, { rootMargin: '200px 0px', threshold: 0.15 });
vids.forEach((v) => vio.observe(v));

// ── capítulos: entram ao aparecer, a janela inclina-se com o scroll e a luz toma a cor do capítulo ──
const chapters = [...document.querySelectorAll<HTMLElement>('.chapter, .faces-sec, .phone-sec, .themes-sec, .trust, .get')];
const rio = new IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) e.target.classList.add('in'); }, { threshold: 0.18 });
chapters.forEach((c) => rio.observe(c));
const windows = [...document.querySelectorAll<HTMLElement>('.chapter .window, .themes-sec .window')];
let ticking = false;
const tilt = () => {
  ticking = false;
  const vh = innerHeight;
  for (const w of windows) {
    const r = w.getBoundingClientRect();
    const p = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / vh));
    const flip = w.closest('.flip') ? -1 : 1;
    w.style.setProperty('--rx', `${(p * 7).toFixed(2)}deg`);
    w.style.setProperty('--ry', `${(-p * 9 * flip).toFixed(2)}deg`);
    w.style.setProperty('--sc', `${(1 - Math.abs(p) * 0.06).toFixed(3)}`);
  }
};
if (!reduce) addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(tilt); } }, { passive: true });
tilt();
const tintIo = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) document.body.style.setProperty('--tint', (e.target as HTMLElement).dataset.tint || '#ffb04d');
}, { threshold: 0.5 });
document.querySelectorAll<HTMLElement>('[data-tint]').forEach((c) => tintIo.observe(c));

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
const facesEl = document.getElementById('faces')!;
for (const f of FACES) {
  const b = document.createElement('button');
  b.className = 'face';
  b.type = 'button';
  const cv = document.createElement('canvas');
  const lab = document.createElement('span');
  lab.textContent = f.label;
  b.append(cv, lab);
  facesEl.append(b);
  const size = innerWidth < 640 ? 84 : 112;
  const a = mountAgent(cv, { shape: f.shape, color: f.color, state: f.state, size, paused: reduce });
  let i = STATES.findIndex(([s]) => s === f.state);
  b.setAttribute('aria-label', `Personagem ${f.label}. Toca para mudar.`);
  b.addEventListener('click', () => {
    i = (i + 1) % STATES.length;
    a.set({ state: STATES[i][0] });
    lab.textContent = STATES[i][1];
  });
}

// ── céus: mudar o tema da página ──
const sw = [...document.querySelectorAll<HTMLButtonElement>('.swatches button')];
for (const b of sw) b.addEventListener('click', () => {
  document.body.dataset.theme = b.dataset.theme!;
  sw.forEach((x) => x.setAttribute('aria-checked', String(x === b)));
});

// ── trailer ──
const dlg = document.getElementById('trailer') as HTMLDialogElement;
const tv = dlg.querySelector('video')!;
document.getElementById('play-trailer')!.addEventListener('click', () => { dlg.showModal(); void tv.play().catch(() => undefined); });
const close = () => { tv.pause(); dlg.close(); };
dlg.querySelector('.close')!.addEventListener('click', close);
dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
dlg.addEventListener('close', () => tv.pause());

// ── transferir: mostra primeiro o sistema de quem visita ──
const mac = /Mac/.test(navigator.platform) || /Mac OS/.test(navigator.userAgent);
if (mac) document.querySelectorAll('.hero .cta').forEach((c) => { const m = c.querySelector('[data-dl="mac"]'); if (m) { m.classList.add('primary'); c.querySelector('[data-dl="win"]')?.classList.remove('primary'); c.prepend(m); } });
