// One request and the small argument it takes to get it right. The sheet goes from hand to hand; you get it last.
import { mountAgent } from '../../brand/mascot/clipy-particles.js';
import { calm, hold } from './shell';

type Face = { set(p: Record<string, unknown>): void };
const CAST = [['Nova', 'lens', '#7db4ff'], ['Max', 'laptop', '#ff8a5c'], ['Iris', 'braces', '#ff8a94']] as const;
// who speaks (3 is you, 4 is Clipy), the line, where the sheet goes, what is on it, how long it stays
type Beat = [who: number, line: string, at: number, look: string, ms: number];
const PLAY: Beat[] = [
  [3, 'We need prices on the site.', 0, 'note', 1900],
  [0, 'Everyone else charges 9 to 19. I kept the receipts.', 0, 'note facts', 2700],
  [1, 'Page built. You’re welcome.', 1, 'page bent', 2300],
  [2, 'The button is crooked.', 2, 'page bent circled', 2100],
  [1, 'That’s called style.', 1, 'page bent circled', 1900],
  [2, 'That’s called crooked.', 1, 'page bent circled', 1900],
  [1, 'Fine.', 1, 'page', 1500],
  [2, 'Now it’s done.', 2, 'page good', 1900],
  [4, 'All yours. Shall I put it online?', 3, 'page good', 0],
];

export function mountArgue(root: HTMLElement) {
  const $ = <T extends Element = HTMLElement>(s: string) => root.querySelector(s) as T;
  root.innerHTML = `<div class="ar-stage"><div class="ar-in">${CAST.map(([name], i) => `<div class="ar-who a${i}"><canvas role="img" aria-label="${name}"></canvas></div>`).join('')}
    <div class="ar-sheet" aria-hidden="true"><div class="ar-hop"><div class="paper"><p>Prices<br>on the<br>site!</p><div class="ar-facts"><i>9</i><i>15</i><i>19</i></div><div class="ar-page"><b>Plans</b><div><i>0</i><i>12</i><i>29</i></div><span>Buy</span></div><em class="ar-mark"></em><em class="ar-ok">OK</em></div></div></div></div></div>
    <p class="ar-line" aria-live="polite"></p>
    <div class="ar-act"><button type="button" class="btn btn-primary yes">Yes, go</button><button type="button" class="btn no">Not yet</button><button type="button" class="btn again">Watch again</button></div>`;
  const sheet = $('.ar-sheet'), hop = $('.ar-hop'), line = $('.ar-line'), act = $('.ar-act');
  const faces = CAST.map(([, shape, color], i) => mountAgent($<HTMLCanvasElement>(`.a${i} canvas`), { shape, color, size: 250, state: 'idle', fps: 30 }) as Face);
  let run = 0, spot = -1;
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const say = (who: number, text: string) => {
    const [name, color] = who === 3 ? ['You', '#f2ede3'] : who === 4 ? ['Clipy', '#d9dde2'] : [CAST[who][0], CAST[who][2]];
    line.style.setProperty('--c', color); line.innerHTML = `<b>${name}</b><span>${text}</span>`;
    line.classList.remove('in'); void line.offsetWidth; line.classList.add('in');
    [...root.querySelectorAll('.ar-who')].forEach((w, i) => w.classList.toggle('on', i === who));
  };
  const show = ([who, text, at, look]: Beat) => {
    sheet.className = `ar-sheet p${at} ${look}`;
    if (at !== spot && !calm) hop.animate([{ transform: 'none' }, { transform: `translateY(-54px) rotate(${at > spot ? 14 : -14}deg)`, offset: 0.45 }, { transform: 'none' }], { duration: 720, easing: 'ease-in-out' });
    spot = at; say(who, text); act.dataset.on = at === 3 ? 'ask' : '';
    faces.forEach((f, i) => f.set({ state: at === 3 ? 'happy' : i === who ? (/bent circled/.test(look) && who === 2 ? 'stalled' : 'talk') : i === at ? 'work' : 'idle' }));
  };
  async function play() {
    const me = ++run; act.dataset.on = ''; spot = -1; sheet.className = 'ar-sheet up'; await wait(350);
    if (calm) return show(PLAY[PLAY.length - 1]);
    for (const beat of PLAY) { if (me !== run) return; show(beat); await wait(beat[4]); }
  }
  hold(hop.firstElementChild as HTMLElement);
  $('.yes').addEventListener('click', () => { say(4, 'It’s online. They’re still talking about the button.'); act.dataset.on = 'end'; root.querySelectorAll('.ar-who').forEach((w, i) => { if (!calm) w.animate([{ transform: 'none' }, { transform: 'translateY(-46px)' }, { transform: 'none' }], { duration: 480, delay: i * 90, easing: 'ease-out' }); }); });
  $('.no').addEventListener('click', () => { say(4, 'No rush. It stays here until you say so.'); });
  $('.again').addEventListener('click', () => void play());
  const stage = $('.ar-stage'), inner = $('.ar-in');
  const fit = () => { const small = root.clientWidth < 720, w = small ? 620 : 1080, k = Math.min(1.1, root.clientWidth / w, Math.max(0.62, (innerHeight - 470) / 430)); root.classList.toggle('small', small); inner.style.cssText = `width:${w}px;left:${(root.clientWidth - w * k) / 2}px;transform:scale(${k})`; stage.style.height = `${430 * k}px`; };
  new ResizeObserver(fit).observe(root); fit();
  new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); void play(); } }, { threshold: 0.5 }).observe(stage);
}
