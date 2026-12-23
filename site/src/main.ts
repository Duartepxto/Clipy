// Clipy — the intro site. Everything that moves here is the app's own engine:
// the bronze clip (android/…/intro.js), the particle agents (brand/mascot), the
// map layout, skies, cards and panels (ported from app/src). The starter team is
// the one the server seeds (server/src/seed.ts).
import '../../brand/tokens.css';
import './style.css';
import './app.css';
import './home.css';
import { hold, reveal } from './shell';
import { mountOffice } from './office';
import { createIntro } from '../../brand/mascot/clip-wire.js';
import { drawAgent, mountAgent } from '../../brand/mascot/clipy-particles.js';
import { svg } from './icons';
import { mountSky } from './sky';

type AgentHandle = { set(p: Record<string, unknown>): void; destroy(): void };
type State = 'idle' | 'work' | 'talk' | 'ask' | 'sleep' | 'happy' | 'stalled';
type Mode = 'ask' | 'edits' | 'auto';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll(s)] as T[];
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const face = (canvas: HTMLCanvasElement, o: Record<string, unknown>) => mountAgent(canvas, o) as AgentHandle;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// same words and colours as the app (map/MapView.tsx, agent/Revolver.tsx)
const STATE_TEXT: Record<State, string> = { idle: 'free', work: 'working', talk: 'replying', ask: 'needs you', sleep: 'asleep', happy: 'done', stalled: 'stopped' };
const STATE_COLOR: Partial<Record<State, string>> = { work: '#7cf0c8', talk: '#7cf0c8', ask: '#ffb04d', stalled: '#ff5d6c', happy: '#c6e86b' };
const stColor = (s: State) => STATE_COLOR[s] || 'var(--c-text-3)';

for (const el of $$('[data-ic]')) el.insertAdjacentHTML('afterbegin', svg(el.dataset.ic!, 13));

// ════════════════ the starter team (server/src/seed.ts) ════════════════
interface Agent { id: string; name: string; role: string; tagline: string; shape: string; color: string; team?: string; central?: boolean; mode: Mode }
const TEAMS = [
  { id: 'eng', name: 'Engineering', color: '#ff8a5c', chief: 'max' },
  { id: 'res', name: 'Research', color: '#7db4ff', chief: 'nova' },
  { id: 'per', name: 'Personal', color: '#c6e86b', chief: 'mila' },
];
const AGENTS: Agent[] = [
  { id: 'clipy', name: 'Clipy', role: 'Your central agent', tagline: 'I organise the team and help when something goes wrong.', shape: 'clip', color: '#e6e8eb', central: true, mode: 'ask' },
  { id: 'max', name: 'Max', role: 'Engineer', tagline: 'Direct. Hates red builds.', shape: 'laptop', color: '#ff8a5c', team: 'eng', mode: 'edits' },
  { id: 'iris', name: 'Iris', role: 'Testing and review', tagline: 'Finds the bug before you do.', shape: 'braces', color: '#ff8a94', team: 'eng', mode: 'ask' },
  { id: 'nova', name: 'Nova', role: 'Researcher', tagline: 'Curious, always cites sources.', shape: 'lens', color: '#7db4ff', team: 'res', mode: 'ask' },
  { id: 'memo', name: 'Memo', role: 'Notes and summaries', tagline: 'Turns chaos into lists.', shape: 'doc', color: '#7cf0c8', team: 'res', mode: 'ask' },
  { id: 'mila', name: 'Mila', role: 'Personal assistant', tagline: 'Handles the day to day.', shape: 'mail', color: '#c6e86b', team: 'per', mode: 'ask' },
];
const A = Object.fromEntries(AGENTS.map((a) => [a.id, a])) as Record<string, Agent>;
const teamOf = (a: Agent) => TEAMS.find((t) => t.id === a.team);
const isChief = (a: Agent) => teamOf(a)?.chief === a.id;

const whenSeen = (el: Element, fn: () => void, threshold = 0.25) => {
  const o = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); fn(); } }, { threshold });
  o.observe(el);
};

// ════════════════ the page ════════════════
const og = new URLSearchParams(location.search).has('og');
if (og) document.body.classList.add('og');
// Clipy comes together out of particles, to the right of the words or below them
const place = () => { const W = innerWidth, wide = W > 860; return wide ? { cx: 1 - Math.max(0.2, (W - 1180) / 2 / W + 0.13), cy: 0.47, frac: 0.74, maxH: 720 } : { cx: 0.5, cy: 0.69, frac: 0.38, maxH: 350 }; };
const hero = createIntro($<HTMLCanvasElement>('#hero-clip'), { ...place(), still: reduce });
addEventListener('resize', () => hero.set(place()));
mountOffice($('#office'));
whenSeen($('.held'), () => hold($('.held')), 0.3);
whenSeen($('#download'), () => { createIntro($<HTMLCanvasElement>('#dl-clip'), { cy: 0.5, frac: 0.86, maxH: 420, still: reduce }); }, 0.25);
reveal('.crew > .lede, .see > .lede, .away .btn, .end-copy > *:not(h2)');

// work out every character's shape while nothing else happens, so that no scene stutters when you reach it
const spare = document.createElement('canvas'); spare.width = spare.height = 60;
const shapes = ['lens', 'laptop', 'braces', 'mail', 'doc', 'clip', 'book', 'globe'];
const warm = () => { const shape = shapes.shift(); if (!shape) return; drawAgent({ t0: 0 }, spare.getContext('2d')!, 60, { shape, color: '#ffffff', state: 'idle', size: 60 }, 1, 9e6); setTimeout(warm, 60); };
setTimeout(warm, 2200);

// the window comes up to you, and the phone turns, as you scroll. Straight transforms, only while something moves.
const win = $('#team'), stand = $('#away-phone'), iphone = $('#away-phone .iphone');
const now3 = { g: 0, p: 0, x: 0 }, to3 = { g: 0, p: 0, x: 0 };
let raf3 = 0;
const tilt = () => {
  raf3 = 0;
  let far = 0;
  for (const k of ['g', 'p', 'x'] as const) { const d = to3[k] - now3[k]; now3[k] += d * 0.16; far = Math.max(far, Math.abs(d)); }
  win.style.transform = `scale(${(0.8 + now3.g * 0.2).toFixed(4)})`;
  iphone.style.transform = `rotateY(${((0.5 - now3.p) * 60 + now3.x * 9).toFixed(2)}deg) rotateX(${((now3.p - 0.5) * 16).toFixed(2)}deg) rotateZ(${((now3.p - 0.5) * -9).toFixed(2)}deg)`;
  if (far > 0.0008) raf3 = requestAnimationFrame(tilt);
};
const aim3 = () => {
  const H = innerHeight, g = $('#grow').getBoundingClientRect(), p = stand.getBoundingClientRect();
  if (p.top > H * 1.6 && g.top > H * 1.4) return;
  to3.g = clamp((H - g.top) / (H * 0.8)); to3.p = clamp((H - p.top) / (H + p.height));
  if (!raf3) raf3 = requestAnimationFrame(tilt);
};
if (!reduce) {
  addEventListener('scroll', aim3, { passive: true }); addEventListener('resize', aim3);
  addEventListener('pointermove', (e) => { to3.x = (e.clientX / innerWidth - 0.5) * 2; aim3(); }, { passive: true });
  aim3();
}

// ════════════════ the map (app/src/map) ════════════════
interface Pt { x: number; y: number }
interface Link { from: string; to: string; kind: 'team' | 'member' }
interface Spot { team: typeof TEAMS[number]; x: number; y: number; right: boolean }
/** map/layout.ts: Clipy in the middle, each chief in front of its team, members fanned out. */
function layout(portrait: boolean) {
  const pos: Record<string, Pt> = { clipy: { x: 0, y: 0 } };
  const spots: Spot[] = [], links: Link[] = [];
  const n = TEAMS.length, rx = portrait ? 230 : 430, ry = portrait ? 380 : 250;
  TEAMS.forEach((t, i) => {
    const angle = -Math.PI * (5 / 6) + (i * 2 * Math.PI) / n;
    const tx = Math.cos(angle) * rx, ty = Math.sin(angle) * ry;
    spots.push({ team: t, x: tx, y: ty, right: Math.cos(angle) >= -0.1 });
    pos[t.chief] = { x: tx, y: ty };
    links.push({ from: 'clipy', to: t.chief, kind: 'team' });
    const rest = AGENTS.filter((a) => a.team === t.id && a.id !== t.chief);
    const spread = Math.min(1.1, 0.5 * rest.length);
    rest.forEach((a, j) => {
      const da = rest.length === 1 ? 0.35 * (i % 2 ? -1 : 1) : -spread / 2 + (spread * j) / (rest.length - 1);
      const r = 190 + (j % 2) * 30;
      pos[a.id] = { x: tx + Math.cos(angle + da) * r, y: ty + Math.sin(angle + da) * r * (portrait ? 1 : 0.9) };
      links.push({ from: t.chief, to: a.id, kind: 'member' });
    });
  });
  return { pos, spots, links };
}
// ligações retas, como na app: os pontos de controlo ficam na própria reta (as partículas seguem-na)
function ctrl(a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y;
  return [a, { x: a.x + dx / 3, y: a.y + dy / 3 }, { x: a.x + (dx * 2) / 3, y: a.y + (dy * 2) / 3 }, b];
}
const curve = (a: Pt, b: Pt) => { const [p0, c1, c2, p3] = ctrl(a, b); return `M${p0.x.toFixed(1)} ${p0.y.toFixed(1)} C${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`; };
const bez = (p: Pt[], t: number): Pt => { const u = 1 - t; return { x: u * u * u * p[0].x + 3 * u * u * t * p[1].x + 3 * u * t * t * p[2].x + t * t * t * p[3].x, y: u * u * u * p[0].y + 3 * u * u * t * p[1].y + 3 * u * t * t * p[2].y + t * t * t * p[3].y }; };

interface MNode { a: Agent; el: HTMLDivElement; label: HTMLSpanElement; h: AgentHandle; state: State; badge?: HTMLSpanElement; cap?: HTMLDivElement; art?: HTMLButtonElement }
const map = $('#map'), world = $('#map-world'), linksEl = $('#map-links') as unknown as SVGSVGElement, flowsCv = $<HTMLCanvasElement>('#map-flows');
mountSky($<HTMLCanvasElement>('#map-sky'), 'brasa', reduce);
const MN: Record<string, MNode> = {};
let L = layout(false), portrait: boolean | null = null;
const cam = { x: 0, y: 0, k: 0.7 };
const teamLabels: HTMLDivElement[] = [];

for (const a of AGENTS) {
  const el = document.createElement('div'); el.className = 'node';
  const size = a.central ? 132 : 120;
  el.innerHTML = `<div class="node-glow"></div><div class="node-hit" role="button" tabindex="0" aria-label="${esc(a.name)}, ${esc(a.role)}" style="width:${size}px;height:${size}px"><canvas></canvas></div>
    <div class="node-label"><b style="color:${a.central ? 'var(--c-text)' : a.color}">${esc(a.name)}</b><span></span></div>`;
  world.appendChild(el);
  const h = face($<HTMLCanvasElement>('canvas', el), { shape: a.shape, color: a.color, size, state: 'idle', fps: 30, chief: isChief(a), assemble: true });
  const n: MNode = { a, el, label: $('.node-label span', el), h, state: 'idle' };
  MN[a.id] = n;
  const hit = $('.node-hit', el);
  hit.addEventListener('click', () => onNode(n));
  hit.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') onNode(n); });
}
for (const s of L.spots) {
  const d = document.createElement('div'); d.className = 'team-label';
  const members = AGENTS.filter((a) => a.team === s.team.id).length;
  d.innerHTML = `<div class="team-name" style="color:${s.team.color}">${s.team.name}</div><div class="team-sub">${members}</div>`;
  world.appendChild(d); teamLabels.push(d);
}

const running = (id: string) => ['work', 'talk', 'ask'].includes(MN[id].state);
function drawLinks() {
  const defs = L.links.map((l) => { const a = L.pos[l.from], b = L.pos[l.to];
    return `<linearGradient id="g-${l.from}-${l.to}" gradientUnits="userSpaceOnUse" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"><stop offset="0" stop-color="${A[l.from].color}" stop-opacity=".42"/><stop offset="1" stop-color="${A[l.to].color}" stop-opacity=".42"/></linearGradient>`; }).join('');
  const paths = L.links.map((l) => { const hot = running(l.from) || running(l.to); const rel = l.kind === 'team' || hot;
    return `<path d="${curve(L.pos[l.from], L.pos[l.to])}" fill="none" stroke="url(#g-${l.from}-${l.to})" stroke-width="${hot ? 3.4 : 2.8}" stroke-linecap="round" stroke-dasharray="0 10" opacity="${rel ? 1 : 0.6}"/>`; }).join('');
  linksEl.innerHTML = `<defs>${defs}</defs>${paths}`;
}
function placeMap() {
  const W = map.clientWidth, p = W < 720;
  if (p !== portrait) {
    portrait = p; L = layout(p);
    for (const id in MN) { const q = L.pos[id]; MN[id].el.style.left = `${q.x}px`; MN[id].el.style.top = `${q.y}px`; }
    L.spots.forEach((s, i) => { const d = teamLabels[i];
      d.style.left = `${s.x}px`; d.style.top = `${s.y + 104}px`; });
    drawLinks();
  }
  const dpr = Math.min(2, devicePixelRatio || 1);
  flowsCv.width = W * dpr; flowsCv.height = map.clientHeight * dpr;
  fit(false);
}
function fit(anim = true) {
  const W = map.clientWidth, H = map.clientHeight;
  const ps = Object.values(L.pos);
  const x0 = Math.min(...ps.map((q) => q.x)) - 110, x1 = Math.max(...ps.map((q) => q.x)) + 110;
  const y0 = Math.min(...ps.map((q) => q.y)) - 110, y1 = Math.max(...ps.map((q) => q.y)) + 130;
  const k = clamp(Math.min((W - (portrait ? 30 : 80)) / (x1 - x0), (H - 210) / (y1 - y0)), 0.35, 1.15);
  cam.k = k; cam.x = -((x0 + x1) / 2) * k; cam.y = -((y0 + y1) / 2) * k - 6;
  applyCam(anim);
}
function applyCam(anim: boolean) {
  world.style.transition = anim && !reduce ? 'transform .85s cubic-bezier(.2,.8,.2,1)' : 'none';
  world.style.transform = `translate(${map.clientWidth / 2 + cam.x}px, ${map.clientHeight / 2 + cam.y}px) scale(${cam.k})`;
  placePop();
}
const toScreen = (q: Pt): Pt => ({ x: map.clientWidth / 2 + cam.x + q.x * cam.k, y: map.clientHeight / 2 + cam.y + q.y * cam.k });

function setState(id: string, s: State, label?: string) {
  const n = MN[id];
  n.state = s; n.h.set({ state: s });
  n.label.textContent = label ?? (n.a.central && s === 'idle' ? 'you · centre' : STATE_TEXT[s]);
  n.label.style.color = stColor(s);
  n.el.querySelector<HTMLElement>('.node-glow')!.style.background = `radial-gradient(circle at 50% 50%, ${n.a.color}${s === 'work' || s === 'talk' ? '30' : '18'}, transparent 62%)`;
  const busy = AGENTS.filter((a) => running(a.id)).length;
  const w = $('#map-working'); w.hidden = !busy; $('span', w).textContent = `${busy} working`;
  drawLinks();
}
function setBadge(id: string, k: number) {
  const n = MN[id]; n.badge?.remove(); n.badge = undefined;
  if (k > 0) { const b = document.createElement('span'); b.className = 'node-badge'; b.title = 'Needs you'; b.textContent = String(k); n.el.appendChild(b); n.badge = b; }
}
/** the caption under whoever is talking (node-caption) */
function caption(id: string, text: string | null) {
  const n = MN[id]; n.cap?.remove(); n.cap = undefined;
  if (!text) return;
  const c = document.createElement('div'); c.className = `node-caption ${isChief(n.a) ? 'chief ' : ''}${n.state === 'work' ? 'work' : 'talk'}`; c.style.setProperty('--c', n.a.color);
  c.innerHTML = `<i class="cap-wave" aria-hidden="true"><b></b><b></b><b></b></i><span>${esc(text)}</span>`;
  n.el.appendChild(c); n.cap = c;
}
/** "X wants to show you …" (node-art) */
function showArt(id: string, title: string | null) {
  const n = MN[id]; n.art?.remove(); n.art = undefined;
  if (!title) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'node-art';
  b.innerHTML = `${svg('eye', 13)} <span><b>${esc(n.a.name)}</b> wants to show you <i>${esc(title)}</i></span>`;
  b.addEventListener('click', () => { kick(n); showArt(id, null); });
  n.el.appendChild(b); n.art = b;
}
const kick = (n: MNode) => n.h.set({ kick: performance.now() });

// flows: a swarm of light carrying a pill along the line (map/FlowsCanvas.tsx)
interface Flow { pts: Pt[]; t0: number; dur: number; color: string; to: MNode; pill: HTMLDivElement; done: () => void }
const flows: Flow[] = [];
function flow(from: string, to: string, label: string, color = A[from].color): Promise<void> {
  return new Promise((done) => {
    const l = L.links.find((x) => (x.from === from && x.to === to) || (x.from === to && x.to === from));
    let pts = l ? ctrl(L.pos[l.from], L.pos[l.to]) : ctrl(L.pos[from], L.pos[to]);
    if (l && l.from !== from) pts = [...pts].reverse();
    const pill = document.createElement('div'); pill.className = 'flow-pill'; pill.textContent = label; pill.style.setProperty('--c', color);
    map.appendChild(pill);
    flows.push({ pts, t0: performance.now(), dur: reduce ? 10 : 1600, color, to: MN[to], pill, done });
  });
}
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function drawFlows(now: number) {
  const ctx = flowsCv.getContext('2d')!;
  const W = map.clientWidth, H = map.clientHeight, dpr = flowsCv.width / Math.max(1, W);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = flows.length - 1; i >= 0; i--) {
    const f = flows[i], k = clamp((now - f.t0) / f.dur), head = easeIO(k), [r, g, b] = hex(f.color);
    for (let j = 0; j < 40; j++) {
      const p = clamp(head - (j / 40) * 0.2);
      if (p <= 0 || (k >= 1 && p >= 1)) continue;
      const s = toScreen(bez(f.pts, p));
      const wob = Math.sin(j * 12.9 + now / 120) * (1.5 + j * 0.1) * Math.sin(p * Math.PI);
      ctx.fillStyle = `rgba(${r},${g},${b},${(1 - j / 40) * 0.9 * Math.sin(Math.min(1, p * 6) * Math.PI / 2)})`;
      ctx.beginPath(); ctx.arc(s.x + wob, s.y - wob, j === 0 ? 3 : 1.5 - j / 60, 0, 7); ctx.fill();
    }
    const gp = toScreen(bez(f.pts, head));
    const grd = ctx.createRadialGradient(gp.x, gp.y, 0, gp.x, gp.y, 24);
    grd.addColorStop(0, `rgba(${r},${g},${b},0.35)`); grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(gp.x, gp.y, 24, 0, 7); ctx.fill();
    f.pill.style.left = `${clamp(gp.x, 80, W - 80)}px`; f.pill.style.top = `${gp.y}px`;
    f.pill.style.opacity = String(k > 0.85 ? (1 - k) / 0.15 : Math.min(1, k * 8));
    if (k >= 1) { f.pill.remove(); flows.splice(i, 1); kick(f.to); f.done(); }
  }
  ctx.globalCompositeOperation = 'source-over';
}

// an approval on the map: the same card the chat shows (chat/Items.tsx → Approval)
let pop: { el: HTMLDivElement; id: string } | null = null;
function placePop() {
  if (!pop) return;
  const W = map.clientWidth, s = toScreen(L.pos[pop.id]), w = pop.el.offsetWidth, h = pop.el.offsetHeight;
  const right = s.x + 70 + w < W - 12;
  pop.el.style.left = `${clamp(right ? s.x + 70 : s.x - 70 - w, 12, W - w - 12)}px`;
  pop.el.style.top = `${clamp(s.y - h / 2, 52, map.clientHeight - h - 120)}px`;
}
function approvalHTML(a: Agent, title: string, detail: string, map = false) {
  return `<div class="card-k" style="color:var(--c-amber)">${a.name.toUpperCase()} NEEDS YOU</div><div class="card-t">${esc(title)}</div><pre class="card-pre">${esc(detail)}</pre>
    <div class="card-actions"><button type="button" class="btn primary" data-v="allow">Allow</button><button type="button" class="btn" data-v="always">Always allow</button><button type="button" class="btn ghost" data-v="deny">Deny</button></div>${map ? '<div class="card-tip">In the app this lands in the chat, and on your phone.</div>' : ''}`;
}
function decide(c: HTMLElement, auto: number, def: string): Promise<string> {
  return new Promise((res) => {
    let done = false;
    const finish = (v: string) => { if (done) return; done = true; res(v); };
    $$<HTMLButtonElement>('button[data-v]', c).forEach((b) => b.addEventListener('click', () => finish(b.dataset.v!)));
    setTimeout(() => finish(def), auto);
  });
}
function mapApproval(id: string, title: string, detail: string): Promise<string> {
  const c = document.createElement('div'); c.className = 'card approval pending map-pop';
  c.innerHTML = approvalHTML(A[id], title, detail, true);
  map.appendChild(c); pop = { el: c, id }; placePop();
  return decide(c, 12000, 'allow').then((v) => { c.remove(); pop = null; return v; });
}
function onNode(n: MNode) { kick(n); if (n.state === 'sleep') setState(n.a.id, 'idle'); }

// the bottom bar on the map: "Ask Clipy anything…"
const mcText = $('#mc-text'), mcSend = $('#mc-send');
mcSend.innerHTML = svg('arrowUp', 16, 2.2);
async function typeAsk(text: string) {
  mcText.classList.add('typed'); mcSend.classList.add('hot');
  for (let i = 1; i <= text.length; i++) { mcText.textContent = text.slice(0, i); await sleep(reduce ? 0 : 24); }
  await sleep(350);
  mcText.textContent = 'Ask Clipy anything…'; mcText.classList.remove('typed'); mcSend.classList.remove('hot');
}
const SCRIPTS: { label: string; run: () => Promise<void> }[] = [
  { label: 'Research MCP for me', run: async () => {
    setState('clipy', 'work', 'asking Nova');
    await flow('clipy', 'nova', 'Research MCP for me');
    setState('clipy', 'idle'); setState('nova', 'work', 'reading 4 sources');
    await sleep(1700);
    setState('nova', 'work', 'asking Memo');
    await flow('nova', 'memo', 'Summarise my notes');
    setState('memo', 'work', 'writing summary.md');
    await sleep(1800);
    await flow('memo', 'nova', '✓ summary.md');
    setState('memo', 'happy'); setState('nova', 'talk'); caption('nova', 'MCP lets any app plug its tools and data into a model.');
    await sleep(2200); caption('nova', null);
    await flow('nova', 'clipy', '✓ MCP notes');
    setState('nova', 'happy'); showArt('nova', 'MCP notes');
    setState('clipy', 'talk'); caption('clipy', 'Nova’s notes are ready. She wants to show you them.');
    await sleep(2600); caption('clipy', null); setState('clipy', 'idle'); setState('memo', 'idle');
    await sleep(800); setState('nova', 'idle');
  } },
  { label: 'Fix the failing build', run: async () => {
    setState('clipy', 'work', 'asking Max');
    await flow('clipy', 'max', 'Fix the failing build');
    setState('clipy', 'idle'); setState('max', 'work', 'running the tests');
    await sleep(1500);
    setState('max', 'work', '2 failing · fixing');
    await sleep(1300);
    setState('max', 'ask'); setBadge('max', 1);
    const v = await mapApproval('max', 'Run the production build', 'command: npm run build\ndescription: Run the production build');
    setBadge('max', 0);
    if (v === 'deny') {
      setState('max', 'talk'); caption('max', 'OK, I won’t run it. The fix is in src/auth.ts.');
      await sleep(2400); caption('max', null); setState('max', 'idle'); return;
    }
    setState('max', 'work', 'npm run build');
    await sleep(1300);
    setState('max', 'work', 'asking Iris');
    await flow('max', 'iris', 'Review the fix');
    setState('iris', 'work', 'reviewing auth.ts');
    await sleep(1600);
    await flow('iris', 'max', '✓ looks good');
    setState('iris', 'happy');
    await flow('max', 'clipy', '✓ build is green');
    setState('max', 'happy'); setState('clipy', 'talk'); caption('clipy', 'Max fixed it: 118 of 118 tests pass, and Iris reviewed it.');
    await sleep(2600); caption('clipy', null);
    setState('clipy', 'idle'); setState('max', 'idle'); setState('iris', 'idle');
  } },
  { label: 'Plan my Friday', run: async () => {
    setState('clipy', 'work', 'asking Mila');
    await flow('clipy', 'mila', 'Plan my Friday');
    setState('clipy', 'idle'); setState('mila', 'work', 'reading your notes');
    await sleep(1700);
    setState('mila', 'work', 'writing friday.md');
    await sleep(1500);
    await flow('mila', 'clipy', '✓ friday.md');
    setState('mila', 'happy'); showArt('mila', 'Friday plan');
    setState('clipy', 'talk'); caption('clipy', 'Mila wrote a plan for Friday. It’s next to her on the map.');
    await sleep(2600); caption('clipy', null); setState('clipy', 'idle'); setState('mila', 'idle');
  } },
  { label: 'What is each agent doing?', run: async () => {
    setState('clipy', 'work');
    await sleep(1100);
    setState('clipy', 'talk'); caption('clipy', 'You have 5 agents, plus me. None are busy right now. Want me to hand anything over?');
    await sleep(3400); caption('clipy', null); setState('clipy', 'idle');
  } },
];
const chipsEl = $('#map-chips');
let busy = false;
async function runScript(i: number) {
  if (busy) return;
  busy = true;
  $$<HTMLButtonElement>('button', chipsEl).forEach((b) => (b.disabled = true));
  try { await typeAsk(SCRIPTS[i].label); await SCRIPTS[i].run(); } finally {
    busy = false;
    $$<HTMLButtonElement>('button', chipsEl).forEach((b) => (b.disabled = false));
  }
}
SCRIPTS.forEach((s, i) => {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = s.label;
  b.addEventListener('click', () => void runScript(i));
  chipsEl.appendChild(b);
});

// Legend · zoom · Fit (bottom left, as in the app)
const legendBtn = $<HTMLButtonElement>('#map-legend-btn'), legend = $('#map-legend');
legendBtn.innerHTML = `${svg('info', 14)}<span class="lbl">Legend</span>`;
$('#map-zoom-out').innerHTML = svg('zoomOut', 14); $('#map-zoom-in').innerHTML = svg('zoomIn', 14);
$('#map-fit').innerHTML = `${svg('fit', 14)}<span class="lbl">Fit</span>`;
legend.innerHTML = (['work', 'ask', 'happy', 'stalled', 'idle'] as State[]).map((s) => `<div><i style="background:${STATE_COLOR[s] || '#726c61'};box-shadow:0 0 8px ${STATE_COLOR[s] || 'transparent'}"></i>${STATE_TEXT[s]}</div>`).join('')
  + `<div>${svg('crown', 12)}Team chief</div><div><span class="legend-dot"></span>streaks of light: work passing between agents</div>`;
legendBtn.addEventListener('click', () => { legend.hidden = !legend.hidden; legendBtn.classList.toggle('on', !legend.hidden); legendBtn.setAttribute('aria-expanded', String(!legend.hidden)); });
const zoomBy = (f: number) => { cam.k = clamp(cam.k * f, 0.3, 2.2); cam.x *= f; cam.y *= f; applyCam(true); };
$('#map-zoom-out').addEventListener('click', () => zoomBy(1 / 1.2));
$('#map-zoom-in').addEventListener('click', () => zoomBy(1.2));
$('#map-fit').addEventListener('click', () => fit(true));
// drag the map with the mouse, double-click to fit (touch keeps scrolling the page)
let pan: { sx: number; sy: number; cx: number; cy: number } | null = null;
map.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0 || (e.target as HTMLElement).closest('button, .node-hit, .map-ask, .card, .map-ctl')) return;
  pan = { sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y }; map.classList.add('panning');
});
addEventListener('pointermove', (e) => { if (!pan) return; cam.x = pan.cx + e.clientX - pan.sx; cam.y = pan.cy + e.clientY - pan.sy; applyCam(false); });
addEventListener('pointerup', () => { pan = null; map.classList.remove('panning'); });
map.addEventListener('dblclick', (e) => { if (!(e.target as HTMLElement).closest('button, .node-hit, .map-ask, .card')) fit(true); });

let mapOn = false;
new IntersectionObserver((es) => { mapOn = es[0].isIntersecting; }).observe(map);
whenSeen(map, async () => { await sleep(900); void runScript(0); }, 0.45);

// ════════════════ loop ════════════════
AGENTS.forEach((a) => setState(a.id, 'idle'));
placeMap();
let rz = 0;
addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { placeMap(); }); });
let looping = 0;
function loop(t: number) { looping = 0; drawFlows(t); if (mapOn || flows.length) looping = requestAnimationFrame(loop); }
new IntersectionObserver((es) => { if (es[es.length - 1].isIntersecting && !looping) looping = requestAnimationFrame(loop); }).observe(map);
