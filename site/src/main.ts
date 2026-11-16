// O site do Clipy: "A Edição Bronze".
import '../../brand/tokens.css';
import './style.css';
import '../../android/app/src/main/assets/intro.js';

type Intro = { stop: () => void };
const intro = (window as unknown as { ClipyIntro: { mount: (c: HTMLCanvasElement, o: object) => Intro } }).ClipyIntro;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll(s)] as T[];
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── abertura: o Clipy forma-se dentro da moldura; ao descer, a moldura abre-se e entra o título ──
const narrow = innerWidth < 700;
intro.mount($<HTMLCanvasElement>('#gate-clip'), { frac: narrow ? 0.2 : 0.3, cy: narrow ? 0.4 : 0.42, still: reduce });
const gate = $('#gate'), stick = $('.gate-stick');
function onGate() {
  const r = gate.getBoundingClientRect();
  const p = clamp(-r.top / (r.height - innerHeight)); // 0 → 1 enquanto a abertura está presa
  const open = ease(p / 0.55);
  stick.style.setProperty('--f', String(1 + open * 2.4));
  stick.style.setProperty('--fo', String(1 - open));
  stick.style.setProperty('--to', String(1 - ease(p / 0.25)));
  stick.style.setProperty('--ty', `${-ease(p / 0.25) * 30}px`);
  const h = ease((p - 0.3) / 0.4);
  stick.style.setProperty('--ho', String(h));
  stick.style.setProperty('--hy', `${(1 - h) * 40}px`);
  stick.style.setProperty('--hp', h > 0.5 ? 'auto' : 'none');
}

// ── títulos: partidos em palavras que entram de baixo, com máscara ──
for (const h of $$('.reveal-words')) {
  let i = 0;
  const walk = (node: Node): Node[] => {
    if (node.nodeType === 3) {
      return (node.textContent || '').split(/(\s+)/).filter(Boolean).map((w) => {
        if (/^\s+$/.test(w)) return document.createTextNode(' ');
        const outer = document.createElement('span'); outer.className = 'w';
        const inner = document.createElement('span'); inner.textContent = w; inner.style.setProperty('--i', String(i++));
        outer.appendChild(inner); return outer;
      });
    }
    const el = node as HTMLElement;
    const kids = [...el.childNodes].flatMap(walk);
    el.replaceChildren(...kids);
    return [el];
  };
  h.replaceChildren(...[...h.childNodes].flatMap(walk));
}
for (const el of $$('.ch-lede, .feats article, .stage-shot, .ticks li, .stats div, .qr, .pocket .btn, .dl-copy .hero-cta')) el.classList.add('fade');
$$('.feats article, .stats div, .ticks li').forEach((el, k) => el.style.setProperty('--d', `${(k % 4) * 0.12}s`));
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
$$('.reveal-words, .fade').forEach((el) => io.observe(el));

// ── vídeos: só carregam e correm quando estão à vista ──
const vio = new IntersectionObserver((es) => es.forEach((e) => {
  const v = e.target as HTMLVideoElement;
  if (e.isIntersecting) { if (!v.src) v.src = v.dataset.src!; void v.play().catch(() => {}); } else v.pause();
}), { rootMargin: '200px 0px' });
$$<HTMLVideoElement>('video[data-src]').forEach((v) => vio.observe(v));

// ── índice fixo: aparece depois da abertura e marca o capítulo à vista ──
const bar = $('#bar'), index = $('#index'), links = $$<HTMLAnchorElement>('#index a');
const chapters = $$('.ch');
function onIndex() {
  const nearEnd = innerHeight + scrollY > document.documentElement.scrollHeight - 220;
  index.classList.toggle('on', gate.getBoundingClientRect().bottom < innerHeight * 0.4 && !nearEnd);
  let cur = chapters[0];
  for (const c of chapters) if (c.getBoundingClientRect().top < innerHeight * 0.5) cur = c;
  links.forEach((a) => a.classList.toggle('on', a.hash === `#${cur.id}`));
  const onPaper = cur.classList.contains('paper') && cur.getBoundingClientRect().top < 60;
  index.classList.toggle('light', cur.classList.contains('paper'));
  bar.classList.toggle('light', onPaper);
  bar.classList.toggle('solid', scrollY > innerHeight * 2.4);
}

// ── janelas que se inclinam e endireitam; telemóvel que roda; palavras que sobem ──
const tilts = $$('.tilt'), phone = $('.phone'), drift = $('#drift');
function onScrollFx() {
  for (const t of tilts) {
    const r = t.getBoundingClientRect();
    const k = ease(clamp((innerHeight - r.top) / (innerHeight * 0.85)));
    t.style.setProperty('--rx', `${(1 - k) * 16}deg`);
    t.style.setProperty('--s', String(0.9 + k * 0.1));
  }
  if (phone) {
    const r = phone.getBoundingClientRect(), k = clamp((innerHeight - r.top) / (innerHeight + r.height));
    phone.style.setProperty('--pr', `${6 - k * 12}deg`);
    phone.style.setProperty('--py', `${(0.5 - k) * 60}px`);
  }
  if (drift) {
    const r = drift.getBoundingClientRect();
    drift.style.setProperty('--sy', String(clamp((innerHeight - r.top) / (innerHeight + r.height)) - 0.5));
  }
}
addEventListener('pointermove', (e) => { if (drift) drift.style.setProperty('--mx', String(e.clientX / innerWidth - 0.5)); });

// ── onda da voz: cada barra com a sua altura ──
$$('.wave i').forEach((b, k) => { b.style.setProperty('--k', String(k)); b.style.setProperty('--a', String(0.3 + Math.abs(Math.sin(k * 1.7)) * 0.7)); });

// ── números que contam ──
const cio = new IntersectionObserver((es) => es.forEach((e) => {
  if (!e.isIntersecting) return;
  cio.unobserve(e.target);
  const el = e.target as HTMLElement, to = Number(el.dataset.count || 0), t0 = performance.now();
  const step = (t: number) => { const k = ease((t - t0) / 1400); el.textContent = String(Math.round(to * k)); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}), { threshold: 0.6 });
$$('[data-count]').forEach((el) => cio.observe(el));

// ── o Clipy a acompanhar-te na transferência ──
let dlIntro: Intro | null = null;
new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting && !dlIntro) dlIntro = intro.mount($<HTMLCanvasElement>('#dl-clip'), { frac: 0.46, cy: 0.46, still: reduce });
}), { threshold: 0.2 }).observe($('#transferir'));

// ── Mac primeiro no Mac ──
if (/Mac/.test(navigator.platform)) $$('.hero-cta').forEach((c) => { const m = c.querySelector('[data-dl="mac"]'); const w = c.querySelector('[data-dl="win"]'); if (m && w) { m.classList.add('light'); w.classList.remove('light'); c.prepend(m); } });

// ── trailer ──
const cinema = $('#cinema'), trailer = $<HTMLVideoElement>('#trailer');
const closeCinema = () => { trailer.pause(); cinema.hidden = true; };
$('#play').addEventListener('click', () => { cinema.hidden = false; trailer.currentTime = 0; void trailer.play().catch(() => {}); });
$('#cinema-x').addEventListener('click', closeCinema);
cinema.addEventListener('click', (e) => { if (e.target === cinema) closeCinema(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !cinema.hidden) closeCinema(); });

let ticking = false;
const frame = () => { ticking = false; onGate(); onIndex(); onScrollFx(); };
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }, { passive: true });
addEventListener('resize', frame);
frame();
