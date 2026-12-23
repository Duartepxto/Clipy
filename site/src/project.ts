// The project page: loose notes that end up under one clip, and the app's own screen around an agent.
import '../../brand/tokens.css';
import './style.css';
import './app.css';
import { mountAgent } from '../../brand/mascot/clipy-particles.js';
import { svg } from './icons';
import { calm as reduce, hold, reveal } from './shell';
import { mountSky } from './sky';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

reveal('.sec-head, .tale > div > p, .rev-wrap, .wants li, .state');
// the name changes on paper, and the four faces an agent has most of the day
const names = $('#names');
new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); hold(names); } }, { threshold: 0.6 }).observe(names);
for (const [state, word] of [['work', 'Working'], ['ask', 'Needs you'], ['happy', 'Done'], ['stalled', 'Stuck']]) {
  const f = document.createElement('figure');
  f.innerHTML = `<canvas role="img" aria-label="Max, ${word.toLowerCase()}"></canvas><figcaption>${word}</figcaption>`;
  $('#moods').append(f);
  mountAgent(f.firstElementChild as HTMLCanvasElement, { shape: 'laptop', color: '#ff8a5c', size: 140, state, fps: 30 });
}
// the notes lie around for a moment, then gather and the clip comes down
const pile = $('#pile');
setTimeout(() => { pile.classList.add('tidy'); setTimeout(() => hold(pile), reduce ? 0 : 700); }, reduce ? 0 : 1700);

// ════════════════ the revolver (agent/Revolver.tsx + systems.ts) ════════════════
interface Sys { key: string; icon: string; label: string; value: string; status: string; panel: () => string }
const kp = (o: { icon: string; kicker: string; title: string; desc?: string; tabs?: string[]; actions?: string; body: string }) =>
  `<div class="kp-top"><span class="kp-back">${svg('back', 13)}Back to chat</span><span class="grow"></span>${o.actions || ''}<span class="icon-btn" title="Close (Esc)">${svg('x', 15)}</span></div>
  <header class="kp-head"><span class="kp-ic">${svg(o.icon, 20)}</span><div class="kp-ttl"><span class="kp-kick">${o.kicker}</span><h2>${o.title}</h2></div></header>
  ${o.desc ? `<p class="kp-desc">${o.desc}</p>` : ''}${o.tabs ? `<div class="kp-tabs">${o.tabs.map((t, i) => `<span class="${i ? '' : 'on'}">${t}</span>`).join('')}</div>` : ''}<div class="kp-body">${o.body}</div>`;
const sec = (label: string, inner: string, aside = '') => `<div class="kp-sec"><div class="kp-sec-h"><span>${label}</span>${aside ? `<span class="grow"></span>${aside}` : ''}</div>${inner}</div>`;
const row = (label: string, hint: string, value: string) => `<div class="kp-row"><div class="kp-row-l"><b>${label}</b>${hint ? `<em>${hint}</em>` : ''}</div><div class="kp-row-v">${value}</div></div>`;
const sw = (on: boolean) => `<span class="switch ${on ? 'on' : ''}"><i></i></span>`;
const kitem = (icon: string, title: string, meta = '', right = '', tone = '') => `<div class="kp-item ${tone}"><span class="kp-item-ic">${svg(icon, 14)}</span><span class="kp-item-t"><b>${title}</b>${meta ? `<em>${meta}</em>` : ''}</span><span class="kp-item-r">${right}</span></div>`;
const field = (label: string, value: string) => `<label class="kp-field"><span>${label}</span><input value="${esc(value)}" readonly tabindex="-1"></label>`;
const MAX = { color: '#ff8a5c', shape: 'laptop', tagline: 'Direct. Hates red builds.' };
const SYSTEMS: Sys[] = [
  { key: 'profile', icon: 'users', label: 'Profile', value: 'Chief · Engineering', status: MAX.tagline, panel: () => kp({ icon: 'users', kicker: 'Profile', title: 'Engineer', tabs: ['Details', 'Voice', 'History'],
    body: `<div class="kp-split">${field('Name', 'Max')}${field('Role', 'Engineer')}</div>${field('Personality', MAX.tagline)}
      ${sec('Team', `<div class="kp-rows">${row('Team', '', 'Engineering')}${row('Team chief', 'Teammates report to them; they report to you.', sw(true))}</div>`)}` }) },
  { key: 'engine', icon: 'cpu', label: 'Engine', value: 'Claude Code · Sonnet', status: 'ready', panel: () => kp({ icon: 'cpu', kicker: 'Engine', title: 'Claude Code · Sonnet (balanced)', desc: 'New conversations use this; a reply already under way finishes with the model it started with.',
    body: sec('Engine', `<div class="kp-tiles" style="grid-template-columns:repeat(3,minmax(0,1fr))"><span class="kp-tile on">${svg('cpu', 18)}<b>Claude Code</b><span>installed</span></span><span class="kp-tile">${svg('cpu', 18)}<b>OpenCode</b><span>installed</span></span><span class="kp-tile">${svg('cpu', 18)}<b>Codex</b><span>installed</span></span></div>`)
      + sec('Model', `<div class="kp-list">${['Account default', 'Opus (most capable)', 'Sonnet (balanced)', 'Haiku (fast)', 'Opus · 1M context'].map((m) => `<div class="kp-item"><span class="kp-item-t"><b>${m}</b></span><span class="kp-item-r">${m.startsWith('Sonnet') ? svg('check', 14) : ''}</span></div>`).join('')}</div>`)
      + sec('Effort', `<div class="kp-pills">${['Low', 'Medium', 'High', 'Max'].map((e) => `<span class="${e === 'Medium' ? 'on' : ''}">${e}</span>`).join('')}</div><p>More effort thinks longer before answering and uses more of your plan.</p>`) }) },
  { key: 'computer', icon: 'screen', label: 'Computer', value: 'This PC · with web', status: 'Clipy/Max', panel: () => kp({ icon: 'screen', kicker: 'Computer', title: 'This computer', desc: 'Max works here, only inside their own folder unless you allow more.',
    body: `<div class="kp-rows">${row('Folder', '<span class="kp-mono">~/Clipy/Max</span>', '<span class="btn sm">Change…</span>')}${row('Can use the web', 'Search and open pages.', sw(true))}${row('Screen', 'A picture of this computer’s screen.', '<span class="btn sm">View screen</span>')}</div>`
      + sec('Latest commands', `<div class="kp-list">${kitem('terminal', '<span class="kp-mono">npm test</span>', '', '09:42')}${kitem('terminal', '<span class="kp-mono">npm run build</span>', '', '09:44')}</div>`) }) },
  { key: 'apps', icon: 'sliders', label: 'Apps', value: '1 app', status: 'MCP and skills', panel: () => kp({ icon: 'sliders', kicker: 'Apps', title: 'Just Clipy’s', tabs: ['Apps', 'Skills'], actions: `<span class="btn sm">${svg('plus', 13)}Add app</span>`,
    body: `<div class="kp-list">${kitem('sparkle', 'Clipy', 'show you things, status on the map, ask teammates for help', 'always')}</div><p class="kp-note">Add any MCP server, by command or by address, and it’s Max’s to use.</p>` }) },
  { key: 'approvals', icon: 'shield', label: 'Approvals', value: 'Edits alone', status: 'nothing pending', panel: () => kp({ icon: 'shield', kicker: 'Approvals', title: 'Edits alone',
    body: sec('Level', `<div class="kp-tiles" style="grid-template-columns:repeat(3,minmax(0,1fr))"><span class="kp-tile">${svg('shieldCheck', 18)}<b>Asks first</b></span><span class="kp-tile on">${svg('shieldPen', 18)}<b>Edits alone</b></span><span class="kp-tile danger">${svg('wand', 18)}<b>Autonomous</b></span></div><p>Edits in their folder without asking; asks before running commands.</p>`)
      + `<div class="kp-rows">${row('Ask before talking to teammates', '', sw(false))}${row('Always allowed', '', 'nothing')}</div>`
      + sec('Recent requests', `<div class="kp-list">${kitem('check', 'Run the tests', 'allowed', '09:42', 'good')}${kitem('check', 'Run the production build', 'allowed', '09:44', 'good')}</div>`) }) },
  { key: 'routines', icon: 'clock', label: 'Routines', value: '1 active', status: 'next at 09:00', panel: () => kp({ icon: 'clock', kicker: 'Routines', title: '1 of 1 on', desc: 'Work Max does on their own, on a schedule. Each run starts a new conversation.', actions: `<span class="btn sm">${svg('plus', 13)}New routine</span>`,
    body: `<div class="kp-rows">${row('Morning build check', 'Every day at 09:00 · next Thu 09:00', sw(true))}</div>` }) },
  { key: 'memory', icon: 'read', label: 'Memory', value: 'CLAUDE.md', status: '3 lines', panel: () => kp({ icon: 'read', kicker: 'Memory', title: '3 notes', actions: '<span class="btn sm primary" aria-disabled="true">Saved</span>',
    desc: 'CLAUDE.md goes into every conversation; Max keeps it up to date, with details in memory/ and summaries of long conversations in memory/conversations/.',
    body: '<pre class="kp-code"># Max\n\n- The web app is in ~/code/shop; tests with npm test.\n- Ana wants green builds before any deploy.\n- Tokens expire in seconds, not milliseconds.</pre>' }) },
  { key: 'activity', icon: 'clipboard', label: 'Activity', value: '2 conversations', status: '14 replies this week', panel: () => kp({ icon: 'clipboard', kicker: 'Activity', title: '2 conversations', tabs: ['What they did', 'Conversations', 'Shown to you', 'Usage · 7 days'],
    body: `<div class="kp-list">${kitem('check', 'Allowed: Run the production build', '', '09:44', 'good')}${kitem('terminal', 'Run the tests', '', '09:42')}${kitem('edit', 'Edited auth.ts', '', '09:41')}${kitem('read', 'Read auth.ts', '', '09:40')}${kitem('users', 'Asked Iris: Review the fix', '', '09:45')}</div>` }) },
];
const revStage = $('#rev-stage'), rev = $('#rev'), revPanel = $('#rev-panel');
mountSky($<HTMLCanvasElement>('#rev-sky'), 'brasa', reduce);
// a órbita da app (map/SettingsHub.tsx): fixa, com uma abertura por baixo para o nome do agente
const slots = SYSTEMS;
const nS = slots.length, gap = 60, stepA = (360 - gap) / (nS - 1);
const raw = slots.map((_, k) => 90 + gap / 2 + k * stepA);
const top = raw.reduce((b, x, k) => (Math.abs(x - 270) < Math.abs(raw[b] - 270) ? k : b), 0);
const ang = slots.map((_, i) => raw[(top + i) % nS]);
let R = 160, sel = 0, touched = false;
rev.style.setProperty('--c', MAX.color);
rev.innerHTML = `<svg class="rev-track" aria-hidden="true"></svg><div class="rev-in"><div class="rev-wheel"></div></div><canvas class="rev-face"></canvas>
  <div class="rev-name"><h2>Max</h2><div class="rev-role" style="color:${MAX.color}">Chief · Engineering</div><div class="rev-state" style="color:var(--c-text-3)"><i style="background:var(--c-text-3)"></i>free</div></div>`;
const wheel = $('.rev-wheel', rev), track = $('.rev-track', rev) as unknown as SVGSVGElement;
mountAgent($<HTMLCanvasElement>('.rev-face', rev), { shape: MAX.shape, color: MAX.color, size: 120, state: 'idle', chief: true, assemble: true });
const chips = slots.map((s, i) => {
  const slot = document.createElement('div'); slot.className = 'rev-slot'; slot.style.transform = `rotate(${ang[i]}deg)`;
  slot.innerHTML = `<i class="rev-spoke"><b></b><b></b><b></b></i><button type="button" class="rev-chip" aria-label="${s.label}: ${s.value} · ${s.status}"><span class="rev-sparks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>${svg(s.icon, 20)}<span class="rev-label"><b>${s.label}</b><i>${esc(s.value)}</i></span></button>`;
  wheel.appendChild(slot);
  const b = $<HTMLButtonElement>('button', slot);
  b.addEventListener('click', () => { touched = true; open(i); });
  return { slot, b, spoke: $('.rev-spoke', slot), label: $('.rev-label', slot) };
});
function sideOf(deg: number) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  if (Math.abs(c) < 0.08) return s < 0 ? 't' : 'b';
  return c >= 0 ? 'r' : 'l';
}
// o círculo só acende quando o traço de partículas lá chega (como na app)
let lit = -1, litT = 0;
function drawRev() {
  const showText = revStage.clientWidth >= 560;
  chips.forEach((c, i) => {
    const on = i === sel;
    c.spoke.style.width = `${R - 24}px`; c.spoke.classList.toggle('on', on);
    c.b.classList.toggle('on', i === lit);
    c.b.style.left = `${R}px`;
    c.b.style.transform = `translate(-50%, -50%) rotate(${-ang[i]}deg) scale(${on ? 1.12 : 1})`;
    c.label.className = `rev-label side-${sideOf(ang[i])} ${showText ? 'show' : ''}`;
  });
}
function sizeRev() {
  R = clamp(revStage.clientWidth * 0.32, 112, 180);
  const S = 2 * R + 150;
  track.setAttribute('width', String(S)); track.setAttribute('height', String(S)); track.setAttribute('viewBox', `${-R - 75} ${-R - 75} ${S} ${S}`);
  track.innerHTML = `<circle r="${R}" fill="none" stroke="var(--c-line-strong)" stroke-opacity=".6" stroke-width="1"/>`;
  drawRev();
}
function open(i: number) {
  const was = sel;
  sel = ((i % nS) + nS) % nS;
  clearTimeout(litT);
  if (reduce || was === sel) lit = sel;
  else { lit = -1; litT = window.setTimeout(() => { lit = sel; drawRev(); }, 620); }
  drawRev();
  revPanel.innerHTML = slots[sel].panel();
}
const step = (d: number) => open(sel + d);
revStage.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { touched = true; step(1); e.preventDefault(); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { touched = true; step(-1); e.preventDefault(); }
});
let revOn = false;
new IntersectionObserver((es) => { revOn = es[0].isIntersecting; }).observe(revStage);
setInterval(() => { if (revOn && !touched && !document.hidden && !reduce) step(1); }, 4200);
revStage.addEventListener('pointerleave', () => setTimeout(() => { touched = false; }, 9000));
sizeRev(); open(0);
addEventListener('resize', () => sizeRev());
