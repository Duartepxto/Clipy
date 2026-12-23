// What every page of the site shares: the dock at the bottom and the wire clip that holds things.
import { mountAgent } from '../../brand/mascot/clipy-particles.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DOWN = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 14.5l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** The agent that looks after each part of the home page. The dock's face changes to match. */
export const GUIDES = [
  { id: 'team', label: 'Map', shape: 'clip', color: '#d9dde2' },
  { id: 'day', label: 'Your day', shape: 'mail', color: '#c6e86b' },
  { id: 'work', label: 'Chats', shape: 'laptop', color: '#ff8a5c' },
  { id: 'tools', label: 'Tools', shape: 'lens', color: '#7db4ff' },
  { id: 'pocket', label: 'Phone', shape: 'doc', color: '#7cf0c8' },
];

/** Same dock on every page, so you can always get anywhere. root is the path to the home page. */
export function mountDock(page: 'home' | 'identity' | 'android', root = '') {
  const items = [...GUIDES.map((g) => ({ ...g, href: `${root}#${g.id}` })),
    { id: 'identity', label: 'Identity', shape: 'clip', color: '#ffb04d', href: page === 'identity' ? '#top' : `${root || './'}identity/` }];
  const dock = document.createElement('div');
  dock.className = 'dock';
  dock.innerHTML = `<canvas aria-hidden="true"></canvas>
    <button type="button" class="dock-now" aria-expanded="false" aria-controls="dock-nav"><span></span>${DOWN}</button>
    <nav id="dock-nav" aria-label="Clipy site">${items.map((i) => `<a href="${i.href}" data-id="${i.id}" style="--c:${i.color}">${i.label}</a>`).join('')}</nav>
    <a class="btn btn-sm btn-primary" href="${root}#download">Download</a>`;
  document.body.append(dock);
  const now = dock.querySelector<HTMLButtonElement>('.dock-now')!, label = now.querySelector('span')!;
  const face = mountAgent(dock.querySelector('canvas')!, { shape: 'clip', color: '#d9dde2', size: 44, state: 'idle' });
  const toggle = (on: boolean) => { dock.classList.toggle('open', on); now.setAttribute('aria-expanded', String(on)); };
  now.addEventListener('click', () => toggle(!dock.classList.contains('open')));
  dock.querySelector('nav')!.addEventListener('click', () => toggle(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && dock.classList.contains('open')) { toggle(false); now.focus(); } });
  addEventListener('pointerdown', (e) => { if (!dock.contains(e.target as Node)) toggle(false); });

  let cur: string | null = null;
  const show = (id: string) => {
    if (id === cur) return;
    cur = id;
    const it = items.find((i) => i.id === id);
    dock.querySelectorAll('nav a').forEach((a) => { if ((a as HTMLElement).dataset.id === id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    label.textContent = it?.label ?? (page === 'android' ? 'Android' : 'Clipy');
    face.set({ shape: it?.shape ?? 'clip', color: it?.color ?? '#d9dde2', assemble: true });
  };
  if (page !== 'home') { show(page); return; }
  const parts = [...document.querySelectorAll<HTMLElement>('main > [data-guide]')];
  let queued = false;
  const look = () => {
    queued = false;
    let id = '';
    for (const p of parts) if (p.getBoundingClientRect().top < innerHeight * 0.5) id = p.dataset.guide!;
    show(id);
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(look); } }, { passive: true });
  look();
}

const BACK = 'M -27 190 L -27 0 A 27 27 0 0 1 27 0 L 27 250 A 34.5 34.5 0 0 1 -42 250 L -42 0 A 42 42 0 0 1 42 0 L 42 165';
const FRONT = 'M 27 250 A 34.5 34.5 0 0 1 -42 250 L -42 0 A 42 42 0 0 1 42 0 L 42 165';
let n = 0;
const wire = (cls: string, d: string, eyes = '') => {
  const id = `st${n++}`;
  return `<svg class="hold ${cls}" viewBox="-60 -60 120 360" aria-hidden="true"><defs><linearGradient id="${id}" x1="-46" y1="0" x2="46" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#7f8286"/><stop offset=".1" stop-color="#f4f5f6"/><stop offset=".22" stop-color="#96999d"/><stop offset=".78" stop-color="#c9cbce"/><stop offset=".9" stop-color="#fff"/><stop offset="1" stop-color="#777a7e"/></linearGradient></defs>
    <path d="${d}" stroke="url(#${id})"/><path class="shine" d="${d}"/>${eyes}</svg>`;
};
/** Clips the wire over the top edge of a window: one loop behind it, one in front, eyes peeking over. */
export function holdWindow(held: HTMLElement) {
  held.insertAdjacentHTML('afterbegin', wire('hold-back', BACK, '<g class="hold-eyes"><ellipse cx="-11" cy="30" rx="8.5" ry="10.5"/><ellipse cx="11" cy="30" rx="8.5" ry="10.5"/><g><circle cx="-11" cy="30" r="4.6"/><circle cx="11" cy="30" r="4.6"/></g></g>'));
  held.insertAdjacentHTML('beforeend', wire('hold-front', FRONT));
  const pupils = held.querySelector<SVGGElement>('.hold-eyes g')!, eyes = held.querySelector('.hold-eyes')!;
  if (!calm) addEventListener('pointermove', (e) => {
    const r = eyes.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 160);
    pupils.style.transform = `translate(${(dx / d) * 3.6 * k}px, ${(dy / d) * 5 * k}px)`;
  }, { passive: true });
  requestAnimationFrame(() => requestAnimationFrame(() => held.classList.add('on')));
}
