// The office at night: what you need, and who does it for you. The lights go on when you arrive.
import { mountAgent } from '../../brand/mascot/clipy-particles.js';
import { calm } from './shell';

type Face = { set(p: Record<string, unknown>): void };
const bars = (n: number) => Array.from({ length: n }, (_, i) => `<i style="--w:${[70, 45, 88, 30, 62, 80, 52, 38][i % 8]}%;--p:${[0, 1, 1, 2, 1, 0, 1, 2][i % 8]}"></i>`).join('');
const ROOMS = [
  { need: 'Need code?', shape: 'laptop', color: '#ff8a5c', line: 'Max writes it, then blames the old code. That was his too.', prop: `<div class="pr-code"><div>${bars(16)}${bars(16)}</div></div>` },
  { need: 'Need facts?', shape: 'lens', color: '#7db4ff', line: 'Nova reads half the internet and comes back with links.', prop: '<div class="pr-wall"><i class="paper"></i><i class="paper"></i><i class="paper"></i><i class="paper"></i><svg viewBox="0 0 300 150" aria-hidden="true"><path pathLength="1" d="M30 34 L128 92 L196 26 L272 98"/></svg></div>' },
  { need: 'Full inbox?', shape: 'mail', color: '#c6e86b', line: 'Mila writes the replies. Asks you before pressing send.', prop: '<div class="pr-mail"><i class="paper"></i><i class="paper"></i><i class="paper"></i></div>' },
  { need: 'Too long?', shape: 'doc', color: '#7cf0c8', line: 'Memo reads all forty pages and gives you the one that matters.', prop: `<div class="pr-long"><div class="paper">${bars(16)}${bars(16)}</div></div><div class="pr-short paper">Could have been an email.</div>` },
  { need: 'Does it work?', shape: 'braces', color: '#ff8a94', line: 'Iris presses every button until one of them breaks.', prop: '<div class="pr-press"><i></i><b></b></div>' },
];
const NEW = [['translator', 'book', '#e0a3ff', 'Speaks nine languages. Quiet in all of them.'], ['travel agent', 'globe', '#63d2ff', 'Knows when flights drop. Tells you, not everyone.'], ['accountant', 'doc', '#ffd166', 'Found the receipt. It was in your coat.']];

export function mountOffice(root: HTMLElement) {
  root.innerHTML = ROOMS.map((r) => `<article class="room" style="--c:${r.color}"><div class="lamp"></div>${r.prop}<canvas aria-hidden="true"></canvas><div class="room-t"><h3>${r.need}</h3><p>${r.line}</p></div></article>`).join('')
    + '<button type="button" class="room free" style="--c:#ffb04d"><span class="lamp"></span><span class="sign paper">Room free</span><canvas aria-hidden="true"></canvas><span class="room-t"><strong>Someone else?</strong><span>Build your own. Knock and see who comes.</span></span></button>';
  const rooms = [...root.querySelectorAll<HTMLElement>('.room')];
  const faces = ROOMS.map((r, i) => mountAgent(rooms[i].querySelector('canvas')!, { shape: r.shape, color: r.color, size: 210, state: 'sleep', fps: 20 }) as Face);
  rooms.slice(0, 5).forEach((el, i) => {
    el.addEventListener('pointerenter', () => { if (el.classList.contains('lit')) faces[i].set({ state: 'happy', fps: 40 }); });
    el.addEventListener('pointerleave', () => { if (el.classList.contains('lit')) faces[i].set({ state: 'work', fps: 20 }); });
  });
  const free = rooms[5];
  let guest: Face | null = null, n = 0;
  free.addEventListener('click', () => {
    const [job, shape, color, line] = NEW[n++ % NEW.length], look = { shape, color, size: 210, state: 'happy', fps: 30, assemble: true };
    if (guest) guest.set(look); else guest = mountAgent(free.querySelector('canvas')!, look) as Face;
    free.style.setProperty('--c', color); free.classList.add('taken');
    free.querySelector('strong')!.textContent = `Your ${job}`; free.querySelector('.room-t span')!.textContent = line;
  });
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    e.target.classList.toggle('here', e.isIntersecting);
    if (!e.isIntersecting || e.target.classList.contains('lit') || (e.target as HTMLElement).dataset.soon) return;
    const i = rooms.indexOf(e.target as HTMLElement); (e.target as HTMLElement).dataset.soon = '1';
    setTimeout(() => { e.target.classList.add('lit'); faces[i]?.set({ state: 'work' }); }, calm ? 0 : 250 + [0, 520, 260, 900, 700, 1200][i]);
  }), { threshold: 0.4 });
  rooms.forEach((r) => io.observe(r));
}
