// The parts every page shares, written into the HTML by vite.config.ts:
//   <!--top-->  <!--dock:project-->  <!--foot-->  <!--ic:github-->  <!--iphone:chat|Alt text-->
export const REPO = 'https://github.com/Duartepxto/Clipy';
const line = (d: string) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
const ICONS: Record<string, [string, string]> = {
  github: ['0 0 16 16', '<path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.72 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8z"/>'],
  win: ['0 0 16 16', '<path fill="currentColor" d="M0 2.3 6.5 1.4v6.2H0zm7.3-1L16 0v7.6H7.3zM0 8.4h6.5v6.2L0 13.7zm7.3 0H16V16l-8.7-1.2z"/>'],
  mac: ['0 0 16 16', '<path fill="currentColor" d="M11.2 8.5c0-1.6 1.3-2.4 1.4-2.4-.8-1.1-2-1.3-2.4-1.3-1-.1-2 .6-2.5.6s-1.3-.6-2.2-.6C4.4 4.8 3.2 5.5 2.6 6.6c-1.2 2.1-.3 5.2.9 6.9.6.8 1.2 1.7 2.1 1.7.8 0 1.2-.5 2.2-.5s1.3.5 2.2.5c.9 0 1.5-.8 2-1.7.6-.9.9-1.9.9-1.9s-1.7-.7-1.7-3.1zM9.6 3.6c.5-.6.8-1.4.7-2.2-.7 0-1.5.5-2 1-.4.5-.8 1.3-.7 2.1.8.1 1.5-.4 2-.9z"/>'],
  android: ['0 0 24 24', '<path fill="currentColor" d="M17.6 9.48l1.84-3.18a.38.38 0 0 0-.66-.38l-1.86 3.22A11.4 11.4 0 0 0 12 8.13c-1.77 0-3.43.38-4.92 1.01L5.22 5.92a.38.38 0 0 0-.66.38L6.4 9.48A10.8 10.8 0 0 0 1 18h22a10.8 10.8 0 0 0-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z"/>'],
  phone: ['0 0 24 24', line('M7 2.8h10a1.6 1.6 0 0 1 1.6 1.6v15.2a1.6 1.6 0 0 1-1.6 1.6H7a1.6 1.6 0 0 1-1.6-1.6V4.4A1.6 1.6 0 0 1 7 2.8zM10.5 5.6h3')],
  down: ['0 0 24 24', line('M12 4v11M7 10.5l5 5 5-5M5 20h14')],
  list: ['0 0 24 24', line('M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4 6.5h.01M4 12h.01M4 17.5h.01')],
  next: ['0 0 24 24', line('M5 12h14M13 6l6 6-6 6')],
  code: ['0 0 24 24', line('M8.5 7.5l-5 4.5 5 4.5M15.5 7.5l5 4.5-5 4.5')],
};
export const icon = (name: string, size = 17) => `<svg class="ic" viewBox="${ICONS[name][0]}" width="${size}" height="${size}" aria-hidden="true">${ICONS[name][1]}</svg>`;

// ── the wire clip, in two halves so that something fits between them
const BACK = 'M -27 190 L -27 0 A 27 27 0 0 1 27 0 L 27 250 A 34.5 34.5 0 0 1 -42 250 L -42 0 A 42 42 0 0 1 42 0 L 42 165';
const FRONT = 'M 27 250 A 34.5 34.5 0 0 1 -42 250 L -42 0 A 42 42 0 0 1 42 0 L 42 165';
const EYES = '<g class="hold-eyes"><ellipse cx="-11" cy="30" rx="8.5" ry="10.5"/><ellipse cx="11" cy="30" rx="8.5" ry="10.5"/><g><circle cx="-11" cy="30" r="4.6"/><circle cx="11" cy="30" r="4.6"/></g></g>';
const half = (cls: string, d: string, id: string, extra: string) => `<svg class="hold ${cls}" viewBox="-60 -60 120 360" aria-hidden="true"><defs><linearGradient id="${id}" x1="-46" y1="0" x2="46" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#7f8286"/><stop offset=".1" stop-color="#f4f5f6"/><stop offset=".22" stop-color="#96999d"/><stop offset=".78" stop-color="#c9cbce"/><stop offset=".9" stop-color="#fff"/><stop offset="1" stop-color="#777a7e"/></linearGradient></defs><path d="${d}" stroke="url(#${id})"/><path class="shine" d="${d}"/>${extra}</svg>`;
export const clipBack = (id: string) => half('hold-back', BACK, `${id}b`, EYES);
export const clipFront = (id: string) => half('hold-front', FRONT, `${id}f`, '');

// ── iPhone 17 Pro in CSS: same proportions (71.9 × 150 mm, 402 × 874 pt), dark aluminium. First drawn for Loumer.
export const iphone = (screen: string, alt: string, root: string) => `<div class="iphone"><i class="key action"></i><i class="key up"></i><i class="key less"></i><i class="key side"></i><i class="key cam"></i><i class="ant a"></i><i class="ant b"></i><i class="ant c"></i><i class="ant d"></i>
  <div class="ip-screen">${screen === 'video'
    ? `<video data-lazy muted loop playsinline preload="none" width="804" height="1748" poster="${root}media/ph-home.webp" aria-label="${alt}"><source data-src="${root}media/phone.mp4" type="video/mp4"></video>`
    : `<img src="${root}media/ph-${screen}.webp" width="804" height="1748" alt="${alt}">`}
    <div class="ip-bar" aria-hidden="true"><time>9:41</time><svg viewBox="0 0 78 14"><g fill="currentColor"><rect x="0" y="8.6" width="3.4" height="4.6" rx="1"/><rect x="5" y="6.2" width="3.4" height="7" rx="1"/><rect x="10" y="3.5" width="3.4" height="9.7" rx="1"/><rect x="15" y=".8" width="3.4" height="12.4" rx="1"/><path d="M33 3.3c2.5 0 4.8 1 6.5 2.6l1.4-1.5A11.4 11.4 0 0 0 33 1.2c-3 0-5.8 1.2-7.9 3.2l1.4 1.5A9.3 9.3 0 0 1 33 3.3zm0 4c1.4 0 2.700.5 3.7 1.5l1.4-1.5a7.3 7.3 0 0 0-10.2 0l1.4 1.5c1-.9 2.3-1.5 3.7-1.5zm2.3 3L33 12.8l-2.3-2.500a3.3 3.3 0 0 1 4.6 0z"/></g><rect x="48.5" y="1" width="24" height="12" rx="3.8" fill="none" stroke="currentColor" opacity=".45"/><rect x="50.3" y="2.8" width="20.4" height="8.4" rx="2.3" fill="currentColor"/><path d="M74 5v4c.9-.3 1.5-1.100 1.5-2S74.9 5.3 74 5z" fill="currentColor" opacity=".5"/></svg></div>
    <i class="ip-island"></i><i class="ip-home"></i></div></div>`;

// a page change may skip its transition (hidden tab, second click); both parts must be there before the first frame
const SKIP = `<style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style><script>for(const n of['pageswap','pagereveal'])addEventListener(n,e=>{const t=e.viewTransition;if(t){for(const k of["ready","finished","updateCallbackDone"])t[k]?.catch(()=>{})}})</script>`;

const PAGES = [['home', '', 'Home'], ['project', 'project/', 'Project'], ['identity', 'identity/', 'Identity'], ['phone', 'phone/', 'Phone']];

export function fill(html: string, path: string) {
  const root = /^\/?index\.html$/.test(path) ? './' : '../';
  if (html.includes('<!--dock:')) html = html.replace('</title>', () => `</title>${SKIP}`);
  return html
    .replace('<!--top-->', () => `<header class="top"><a class="brand" href="${root}" aria-label="Clipy home"><img src="${root}logo-mark.svg" alt="" width="26" height="26"><span>clipy</span></a><a class="top-gh" href="${REPO}">${icon('github', 19)}GitHub</a></header>`)
    .replace(/<!--dock:(\w+)-->/, (_, page) => `<div class="dock" id="dock"><div class="dock-in">${page === 'download' ? '' : '<i class="dock-on"></i>'}<nav aria-label="Clipy site">${PAGES.map(([id, href, name]) => `<a href="${root}${href}"${id === page ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav><a class="dock-gh" href="${REPO}" aria-label="Clipy on GitHub">${icon('github', 20)}</a><a class="btn btn-sm btn-primary" href="${root}download/"${page === 'download' ? ' aria-current="page"' : ''} aria-label="Download">${icon('down', 17)}<span>Download</span></a></div></div>`)
    .replace('<!--foot-->', () => `<footer class="foot"><a class="brand" href="${root}"><img src="${root}logo-mark.svg" alt="" width="22" height="22"><span>clipy</span></a><span>Agents that stick with you.</span><nav aria-label="Footer">${PAGES.slice(1).map(([, href, name]) => `<a href="${root}${href}">${name}</a>`).join('')}<a href="${root}download/">Download</a><a href="${REPO}">${icon('github', 16)}GitHub</a></nav></footer>`)
    .replace(/<!--iphone:([\w-]+)\|(.*?)-->/g, (_, screen, alt) => iphone(screen, alt, root))
    .replace(/<!--ic:(\w+)-->/g, (_, n) => icon(n));
}
