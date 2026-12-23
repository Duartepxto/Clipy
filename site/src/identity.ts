// The identity page. The clip and the characters come from the app's own engines in brand/mascot.
import '../../brand/tokens.css';
import './identity.css';
import { createIntro } from '../../brand/mascot/clip-wire.js';
import { mountAgent } from '../../brand/mascot/clipy-particles.js';
import { mountSky, type Theme } from './sky';
import mark from '../../brand/logo/clipy-mark.svg?url';
import markInk from '../../brand/logo/clipy-mark-ink.svg?url';
import lockup from '../../brand/logo/clipy-lockup.svg?url';
import lockupInk from '../../brand/logo/clipy-lockup-ink.svg?url';
import word from '../../brand/logo/clipy-wordmark.svg?url';

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll(s)] as T[];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const seen = (el: Element, fn: (on: boolean) => void, margin = '0px') => new IntersectionObserver((e) => fn(e[e.length - 1].isIntersecting), { rootMargin: margin }).observe(el);

// ── opening: the wire forms in front of the name, and stops drawing when it is off screen
let opening: { destroy(): void } | null = null, first = true;
seen($('#top'), (on) => {
  if (on && !opening) { opening = createIntro($<HTMLCanvasElement>('#open-clip'), { frac: innerWidth < 900 ? Math.min(0.68, (innerWidth * 0.62) / innerHeight) : 0.72, cy: 0.47, maxH: 760, still: reduce || !first }); first = false; }
  else if (!on && opening) { opening.destroy(); opening = null; }
});

// ── the bar: away on the way down, back on the way up
const bar = $('.top');
let last = 0;
addEventListener('scroll', () => { const y = scrollY; bar.classList.toggle('solid', y > 60); if (Math.abs(y - last) > 6) { bar.classList.toggle('away', y > last && y > 200); last = y; } }, { passive: true });

// ── things rise once as they come in
for (const el of $$('.big, .head, .symbol-copy, .wires h2, .wires figure, .icon > div:last-child, .faces article, .says > div, .shot, .files h2')) el.classList.add('rise');
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
$$('.rise, .plan').forEach((el) => io.observe(el));

const plan = $('#plan'), guides = $<HTMLButtonElement>('#guides');
guides.addEventListener('click', () => guides.setAttribute('aria-pressed', String(!plan.classList.toggle('bare'))));

// ── colour
const copy = (hex: string, name: string, use: string, ink: string) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'sw'; b.style.cssText = `background:${hex};color:${ink}`;
  b.innerHTML = `<b>${name}</b><span>${use}<br><code aria-live="polite">${hex}</code></span>`;
  b.setAttribute('aria-label', `${name}, copy ${hex}`);
  const c = b.querySelector('code')!;
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(hex); c.textContent = 'copied'; } catch { c.textContent = hex; return; }
    setTimeout(() => { c.textContent = hex; }, 1300);
  });
  return b;
};
const INK = '#17150f';
$('#swatches').append(copy('#0a0908', 'Night', 'The room you work in', '#f4efe4'), copy('#f4efe4', 'Paper', 'Text, and pages like this', INK), copy('#d9dde2', 'Steel', 'The clip', INK), copy('#ffb04d', 'Amber', 'Needs you', INK));
$('#who').append(copy('#ff8a5c', 'Coral', 'Max', INK), copy('#7db4ff', 'Sky', 'Nova', INK), copy('#c6e86b', 'Lime', 'Mila', INK), copy('#7cf0c8', 'Mint', 'Memo', INK), copy('#ff8a94', 'Rose', 'Iris', INK));
const SKIES: [Theme, string, string, string][] = [
  ['brasa', 'Ember', '#0a0908', 'radial-gradient(ellipse at 50% 50%, #ffb04d14, transparent 70%)'],
  ['noite', 'Starry night', '#080a14', 'radial-gradient(ellipse at 50% 120%, #2b3f9440, transparent 60%)'],
  ['por-do-sol', 'Sunset', '#10080b', 'radial-gradient(ellipse at 50% 112%, #ff7a3d40, #ff4f7a1c 34%, transparent 62%)'],
  ['aurora', 'Aurora', '#040d0a', 'radial-gradient(ellipse at 30% -10%, #29f2a622, transparent 60%)'],
  ['oceano', 'Ocean', '#030c11', 'radial-gradient(ellipse at 50% -10%, #2aa7d62b, transparent 60%)'],
];
for (const [id, name, hex, sky] of SKIES) {
  const f = document.createElement('figure');
  f.style.background = `${sky}, ${hex}`;
  f.innerHTML = `<canvas aria-hidden="true"></canvas><figcaption>${name}<code>${hex}</code></figcaption>`;
  $('#skies').append(f);
  mountSky(f.querySelector('canvas')!, id, reduce);
}

// ── type: letters get heavier near the pointer
const glyphs = $('#glyphs'), letters = $$('#glyphs span');
glyphs.addEventListener('pointermove', (e) => letters.forEach((l) => {
  const r = l.getBoundingClientRect(), d = Math.abs(e.clientX - (r.left + r.width / 2)) / innerWidth;
  l.style.setProperty('--w', String(Math.round(Math.max(200, 800 - d * 1500))));
}));
glyphs.addEventListener('pointerleave', () => letters.forEach((l) => l.style.removeProperty('--w')));

// ── characters
type Handle = { set(p: Record<string, unknown>): void };
const CAST = [
  ['Clipy', 'keeps the team together', 'clip', '#e6e8eb'], ['Max', 'writes the code', 'laptop', '#ff8a5c'], ['Iris', 'finds the bug', 'braces', '#ff8a94'], ['Nova', 'reads everything', 'lens', '#7db4ff'],
  ['Memo', 'takes the notes', 'doc', '#7cf0c8'], ['Mila', 'answers the email', 'mail', '#c6e86b'], ['Paige', 'reads long books', 'book', '#ffb04d'], ['Atlas', 'watches the web', 'globe', '#7cf0c8'],
] as const;
const STATES = [['idle', 'Free'], ['work', 'Working'], ['talk', 'Replying'], ['ask', 'Needs you'], ['happy', 'Done'], ['stalled', 'Stopped'], ['sleep', 'Asleep']] as const;
const size = innerWidth < 900 ? 140 : 196;
const cast: Handle[] = CAST.map(([name, job, shape, color]) => {
  const d = document.createElement('div');
  d.style.setProperty('--c', color);
  d.innerHTML = `<canvas aria-hidden="true"></canvas><b>${name}</b><span>${job}</span>`;
  $('#cast').append(d);
  return mountAgent(d.querySelector('canvas')!, { shape, color, state: 'idle', size });
});
let touched = false;
const pick = (i: number) => {
  $$('#states button').forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
  cast.forEach((h, k) => setTimeout(() => h.set({ state: STATES[i][0] }), k * 60));
};
STATES.forEach(([, label], i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label;
  b.addEventListener('click', () => { touched = true; pick(i); });
  $('#states').append(b);
});
pick(0);
let castOn = false, cur = 0;
seen($('#cast'), (on) => { castOn = on; });
if (!reduce) setInterval(() => { if (castOn && !touched && !document.hidden) pick(cur = (cur + 1) % 5); }, 3200);
mountAgent($<HTMLCanvasElement>('#badge-face'), { shape: 'laptop', color: '#ff8a5c', state: 'idle', size: 170 });

// ── beads and grains
function paint(sel: string, draw: (c: CanvasRenderingContext2D, w: number, h: number, t: number) => void) {
  const cv = $<HTMLCanvasElement>(sel), c = cv.getContext('2d')!;
  let raf = 0;
  const frame = (ms: number) => {
    const k = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); }
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, w, h);
    draw(c, w, h, reduce ? 2.2 : ms / 1000);
    if (!reduce) raf = requestAnimationFrame(frame);
  };
  seen(cv, (on) => { cancelAnimationFrame(raf); if (on) raf = requestAnimationFrame(frame); });
}
const dot = (c: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
paint('#beads', (c, w, h, t) => {
  const a = [22, h * 0.72], m = [w * 0.46, h * 0.3], b = [w - 22, h * 0.62];
  const at = (u: number) => (u < 0.5 ? [a[0] + (m[0] - a[0]) * u * 2, a[1] + (m[1] - a[1]) * u * 2] : [m[0] + (b[0] - m[0]) * (u * 2 - 1), m[1] + (b[1] - m[1]) * (u * 2 - 1)]);
  const n = Math.round(w / 8), head = (t * 0.32) % 1.25;
  for (let i = 0; i <= n; i++) {
    const u = i / n, [x, y] = at(u), near = Math.max(0, 1 - Math.abs(u - head) * 9);
    dot(c, x, y, 1.3 + near * 1.7, near > 0.02 ? `rgba(255,176,77,${0.35 + near * 0.65})` : 'rgba(217,221,226,.34)');
  }
  for (const [p, col] of [[a, '#ff8a5c'], [m, '#d9dde2'], [b, '#7db4ff']] as const) { dot(c, p[0], p[1], 17, '#0a0908'); dot(c, p[0], p[1], 8, col); }
});
const seeds = Array.from({ length: 520 }, () => [Math.random(), Math.random(), Math.random(), Math.random()]);
const wire = $<SVGPathElement>('#clip-path'), len = wire.getTotalLength();
const home = seeds.map((_, i) => { const p = wire.getPointAtLength((i / seeds.length) * len); return [p.x, p.y - 121]; });
paint('#grains', (c, w, h, t) => {
  const k = (h * 0.86) / 344, cyc = (t % 7) / 7, out = cyc < 0.25 ? 1 - cyc / 0.25 : cyc > 0.8 ? (cyc - 0.8) / 0.2 : 0, e = out * out * (3 - 2 * out);
  seeds.forEach(([r1, r2, r3, r4], i) => {
    const hx = w / 2 + home[i][0] * k + (r1 - 0.5) * 3, hy = h / 2 + home[i][1] * k + (r2 - 0.5) * 3;
    const x = hx + ((r3 * w - hx) + Math.sin(t + i) * 8) * e, y = hy + ((r4 * h - hy) + Math.cos(t * 0.8 + i) * 8) * e;
    dot(c, x, y, 0.6 + r1 * 1.1, `rgba(${r2 > 0.75 ? '255,226,190' : '226,160,98'},${(0.45 + r3 * 0.55) * (1 - e * 0.55)})`);
  });
});

// ── files
for (const [label, url, file] of [['Symbol', mark, 'clipy-mark.svg'], ['Symbol, ink', markInk, 'clipy-mark-ink.svg'], ['Logo', lockup, 'clipy-logo.svg'], ['Logo, ink', lockupInk, 'clipy-logo-ink.svg'], ['Name only', word, 'clipy-name.svg']]) {
  const a = document.createElement('a');
  a.href = url; a.download = file; a.textContent = label;
  $('#file-row').append(a);
}
