// What every page of the site does: the clip on the dock, eyes that follow the pointer,
// recordings that play only while you see them, things that rise once, and download links.
import { clipBack, clipFront } from '../partials';

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll(s)] as T[];

// ── dock: the clip holds the page you are on and tries on the others as you point at them
const dock = document.querySelector<HTMLElement>('#dock');
if (dock) {
  const links = $$<HTMLAnchorElement>('#dock nav a'), here = links.find((a) => a.hasAttribute('aria-current')) ?? links[0];
  const hold = (a: HTMLElement) => dock.style.setProperty('--at', `${a.offsetLeft}px`);
  const back = () => hold(here);
  links.forEach((a) => { a.addEventListener('pointerenter', () => hold(a)); a.addEventListener('focus', () => hold(a)); a.addEventListener('blur', back); });
  dock.querySelector('nav')!.addEventListener('pointerleave', back);
  back();
  void document.fonts?.ready.then(back);
  addEventListener('resize', back);
  requestAnimationFrame(() => requestAnimationFrame(() => dock.classList.add('ready')));
}

/** Clips the wire over the top edge of something: one loop behind it, one in front. */
let n = 0;
export function hold(el: HTMLElement) {
  const id = `h${n++}`;
  el.insertAdjacentHTML('afterbegin', clipBack(id));
  el.insertAdjacentHTML('beforeend', clipFront(id));
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
}
if (!calm) addEventListener('pointermove', (e) => {
  for (const eyes of $$('.hold-eyes')) {
    const r = eyes.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) continue;
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 160);
    eyes.querySelector<SVGGElement>('g')!.style.transform = `translate(${(dx / d) * 3.6 * k}px, ${(dy / d) * 5 * k}px)`;
  }
}, { passive: true });

// ── recordings: load when close, play while visible (never on their own with reduced motion)
for (const v of $$<HTMLVideoElement>('video[data-lazy]')) {
  if (calm) v.controls = true;
  let loaded = false;
  new IntersectionObserver((es) => {
    const on = es[es.length - 1].isIntersecting;
    if (on && !loaded) { loaded = true; v.preload = 'auto'; v.autoplay = !calm; for (const s of v.querySelectorAll('source')) s.src = s.dataset.src!; v.load(); }
    if (calm) return;
    if (on) void v.play().catch(() => {}); else v.pause();
  }, { rootMargin: '200px 0px' }).observe(v);
}

/** Everything that matches rises once, when it comes in; sections draw their line. */
export function reveal(sel: string) {
  $$(sel).forEach((el) => el.classList.add('reveal'));
  if (!calm) $$('.sec h2, .dl h2').forEach((h) => {
    let i = 0;
    h.setAttribute('aria-label', h.textContent!);
    h.innerHTML = h.textContent!.split(' ').map((w) => `<span class="w" aria-hidden="true" style="--i:${i++}">${w.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`).join(' ');
    h.classList.add('words');
  });
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
  $$('.reveal, .sec, .words').forEach((el) => io.observe(el));
}

// ── downloads: each button points straight at its file. The page ships with links to a version
// that exists; when GitHub answers they move to the newest one that has that file.
if (document.querySelector('[data-dl]')) void (async () => {
  try {
    const r = await fetch('https://api.github.com/repos/Duartepxto/Clipy/releases/latest', { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return;
    const release = await r.json() as { tag_name: string; assets: { name: string; browser_download_url: string }[] };
    const files = { win: /^Clipy-Setup.*\.exe$/, mac: /arm64\.dmg$/, intel: /x64\.dmg$/, apk: /^Clipy-Android\.apk$/ };
    for (const [kind, name] of Object.entries(files)) {
      const url = release.assets.find((a) => name.test(a.name))?.browser_download_url;
      if (url?.startsWith('https://github.com/Duartepxto/Clipy/')) for (const a of $$<HTMLAnchorElement>(`[data-dl="${kind}"]`)) a.href = url;
    }
    for (const el of $$('[data-version]')) el.textContent = `Version ${release.tag_name.replace(/^v/, '')}`;
  } catch { /* the links in the page already work */ }
})();

// on a Mac, the Mac button goes first
if (/Mac/.test(navigator.platform) && navigator.maxTouchPoints < 2) for (const c of $$('.cta')) {
  const m = c.querySelector('[data-dl="mac"]'), w = c.querySelector('[data-dl="win"]');
  if (!m || !w) continue;
  m.classList.add('btn-primary'); w.classList.remove('btn-primary'); c.prepend(m);
  m.querySelector('span')!.textContent = 'Download for Mac'; w.querySelector('span')!.textContent = 'Windows';
}
