import { latestClipyRelease } from '../../shared/releases';
// Clipy — the intro site. Everything that moves here is the app's own engine:
// the bronze clip (android/…/intro.js), the particle agents (brand/mascot), the
// map layout, skies, cards and panels (ported from app/src). The starter team is
// the one the server seeds (server/src/seed.ts).
import '../../brand/tokens.css';
import './style.css';
import './app.css';
import '../../android/app/src/main/assets/intro.js';
import { mountAgent } from '../../brand/mascot/clipy-particles.js';
import { svg } from './icons';
import { mountSky, type Theme } from './sky';

type Intro = { stop: () => void };
type AgentHandle = { set(p: Record<string, unknown>): void; destroy(): void };
type State = 'idle' | 'work' | 'talk' | 'ask' | 'sleep' | 'happy' | 'stalled';
type Mode = 'ask' | 'edits' | 'auto';

const ClipyIntro = (window as unknown as { ClipyIntro: { mount: (c: HTMLCanvasElement, o: object) => Intro } }).ClipyIntro;
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll(s)] as T[];
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = () => innerWidth < 700;
const face = (canvas: HTMLCanvasElement, o: Record<string, unknown>) => mountAgent(canvas, o) as AgentHandle;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const md = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`(.+?)`/g, '<code>$1</code>');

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
const subOf = (a: Agent) => (a.central ? 'Central agent' : `${isChief(a) ? 'Chief · ' : ''}${teamOf(a)?.name || a.role}`);
const capsOf = (a: Agent) => (a.central ? 'CENTRAL AGENT' : `${isChief(a) ? 'CHIEF · ' : ''}${(teamOf(a)?.name || a.role).toUpperCase()}`);

// ════════════════ hero ════════════════
const og = new URLSearchParams(location.search).has('og');
if (og) document.body.classList.add('og');
ClipyIntro.mount($<HTMLCanvasElement>('#hero-clip'), narrow()
  ? { cx: 0.5, cy: 0.25, frac: 0.34, still: reduce }
  : { cx: 0.74, cy: 0.5, frac: og ? 0.8 : 0.66, still: reduce || og });

// ════════════════ nav ════════════════
const nav = $('#nav');
const navLinks = $$<HTMLAnchorElement>('.nav-links a');
const sections = navLinks.map((a) => $(a.hash)).filter(Boolean);
function onNav() {
  nav.classList.toggle('solid', scrollY > 30);
  let cur = '';
  for (const s of sections) if (s.getBoundingClientRect().top < innerHeight * 0.45) cur = `#${s.id}`;
  navLinks.forEach((a) => a.classList.toggle('on', a.hash === cur));
}

// ════════════════ reveal + lazy media ════════════════
for (const el of $$('.sec-head, .map, .skies, .work, .rev-wrap, .recs, .pocket-copy, .phone-wrap, .engine, .priv, .dl-copy, .strip')) el.classList.add('reveal');
for (const g of $$('.grid3, .engines')) [...g.children].forEach((c, i) => { c.classList.add('reveal'); (c as HTMLElement).style.setProperty('--d', `${i * 0.08}s`); });
const rio = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
$$('.reveal').forEach((el) => rio.observe(el));
const whenSeen = (el: Element, fn: () => void, threshold = 0.25) => {
  const o = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); fn(); } }, { threshold });
  o.observe(el);
};
// recordings: load when close, play while visible (never autoplay with reduced motion)
for (const v of $$<HTMLVideoElement>('video[data-lazy]')) {
  if (reduce) v.controls = true;
  let loaded = false;
  new IntersectionObserver((es) => {
    const on = es[0].isIntersecting;
    if (on && !loaded) { loaded = true; v.preload = 'auto'; v.autoplay = !reduce; for (const s of $$<HTMLSourceElement>('source[data-src]', v)) s.src = s.dataset.src!; v.load(); }
    if (reduce) return;
    if (on) void v.play().catch(() => {}); else v.pause();
  }, { rootMargin: '200px 0px', threshold: 0 }).observe(v);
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
const mapSky = mountSky($<HTMLCanvasElement>('#map-sky'), 'brasa', reduce);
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
  const h = face($<HTMLCanvasElement>('canvas', el), { shape: a.shape, color: a.color, size, state: 'idle', chief: isChief(a), assemble: true });
  const n: MNode = { a, el, label: $('.node-label span', el), h, state: 'idle' };
  MN[a.id] = n;
  const hit = $('.node-hit', el);
  hit.addEventListener('click', () => onNode(n));
  hit.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') onNode(n); });
}
for (const s of L.spots) {
  const d = document.createElement('div'); d.className = 'team-label';
  const members = AGENTS.filter((a) => a.team === s.team.id).length;
  d.innerHTML = `<div class="team-name" style="color:${s.team.color}">${s.team.name.toUpperCase()}</div><div class="team-sub">Chief · ${A[s.team.chief].name} · ${members}</div><span class="team-add" aria-hidden="true">${svg('plus', 11, 2)}</span>`;
  world.appendChild(d); teamLabels.push(d);
}

const running = (id: string) => ['work', 'talk', 'ask'].includes(MN[id].state);
function drawLinks() {
  const defs = L.links.map((l) => { const a = L.pos[l.from], b = L.pos[l.to];
    return `<linearGradient id="g-${l.from}-${l.to}" gradientUnits="userSpaceOnUse" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"><stop offset="0" stop-color="${A[l.from].color}" stop-opacity=".42"/><stop offset="1" stop-color="${A[l.to].color}" stop-opacity=".42"/></linearGradient>`; }).join('');
  const paths = L.links.map((l) => { const hot = running(l.from) || running(l.to); const rel = l.kind === 'team' || hot;
    return `<path d="${curve(L.pos[l.from], L.pos[l.to])}" fill="none" stroke="url(#g-${l.from}-${l.to})" stroke-width="${hot ? 1.2 : 0.8}" opacity="${rel ? 0.9 : 0.3}"/>`; }).join('');
  linksEl.innerHTML = `<defs>${defs}</defs>${paths}`;
}
function placeMap() {
  const W = map.clientWidth, p = W < 720;
  if (p !== portrait) {
    portrait = p; L = layout(p);
    for (const id in MN) { const q = L.pos[id]; MN[id].el.style.left = `${q.x}px`; MN[id].el.style.top = `${q.y}px`; }
    L.spots.forEach((s, i) => { const d = teamLabels[i];
      d.style.left = `${s.x + (s.right ? 72 : -72)}px`; d.style.top = `${s.y - 34}px`;
      d.style.transform = s.right ? 'none' : 'translateX(-100%)'; d.style.textAlign = s.right ? 'left' : 'right'; });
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
  const c = document.createElement('div'); c.className = `node-caption ${n.state === 'work' ? 'work' : 'talk'}`; c.style.setProperty('--c', n.a.color);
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

// the five skies
const THEMES = $$<HTMLButtonElement>('.skies button');
for (const b of THEMES) b.addEventListener('click', () => {
  const t = b.dataset.theme as Theme;
  map.dataset.theme = t; mapSky.set(t);
  THEMES.forEach((x) => x.classList.toggle('on', x === b));
});

let mapOn = false;
new IntersectionObserver((es) => { mapOn = es[0].isIntersecting; }).observe(map);
whenSeen(map, async () => { await sleep(900); void runScript(0); }, 0.45);

// ════════════════ conversations (app/src/chat) ════════════════
type Cat = 'read' | 'edit' | 'run' | 'search' | 'web' | 'agent' | 'show' | 'other';
interface Tool { cat: Cat; title: string; detail?: string }
type Step =
  | { user: string } | { think: number } | { say: string } | { tools: Tool[] }
  | { artifact: { title: string; kind: string; note: string } }
  | { proposal: { summary: string; agents: { name: string; role: string; shape: string; color: string }[]; team: string } }
  | { turn: string };
const CAT_ICON: Record<Cat, string> = { read: 'read', edit: 'edit', run: 'terminal', search: 'search', web: 'globe', agent: 'users', show: 'eye', other: 'sparkle' };
const MODES: { id: Mode; name: string; short: string; desc: string }[] = [
  { id: 'auto', name: 'Auto', short: 'Auto', desc: 'Accepts everything without asking' },
  { id: 'ask', name: 'Manual', short: 'Manual', desc: 'Always asks before touching anything' },
  { id: 'edits', name: 'Accept edits', short: 'Edits', desc: 'Accepts edits, asks about the rest' },
];
const TOOLS = [
  { label: 'Screen', icon: 'screen', hint: 'See this computer’s screen' }, { label: 'Files', icon: 'folder', hint: 'File explorer' },
  { label: 'Editor', icon: 'edit', hint: 'Text editor' }, { label: 'Changes', icon: 'diff', hint: 'What changed in the files' },
  { label: 'Commands', icon: 'terminal', hint: 'Commands it ran' }, { label: 'Browser', icon: 'globe', hint: 'Pages it opened' },
  { label: 'Phone', icon: 'phone', hint: 'Android emulator or phone' },
];
const DEMOS: Record<string, { agent: Agent; deny: string; steps: Step[] }> = {
  approve: {
    agent: A.max, deny: 'OK, I won’t run it. The fix is in `src/auth.ts` whenever you want to try it.',
    steps: [
      { user: 'The build is red again. Can you fix it?' }, { think: 900 },
      { tools: [{ cat: 'read', title: 'Read auth.ts' }, { cat: 'search', title: 'Searched “expires”' }] },
      { say: 'The token check looks off. Running the tests to be sure.' },
      { tools: [{ cat: 'run', title: 'Run the tests', detail: 'command: npm test\ndescription: Run the tests' }] },
      { say: '2 tests fail. The token check compares seconds with milliseconds, so every session looks expired. Fixing it.' },
      { tools: [{ cat: 'edit', title: 'Edited auth.ts', detail: 'file_path: src/auth.ts\nold_string:\n- if (exp < Date.now()) return null\nnew_string:\n+ if (exp * 1000 < Date.now()) return null' },
        { cat: 'run', title: 'Run the tests', detail: 'command: npm test\ndescription: Run the tests' }] },
      { say: 'Fixed. **118 of 118** tests pass now; the change is one line in `src/auth.ts`.' },
      { turn: '41s · $0.062' },
    ],
  },
  show: {
    agent: A.nova, deny: 'OK, I won’t create the file. Here it is in words: signups are up 18% this week and every build is green.',
    steps: [
      { user: 'How is the launch going? Show me, don’t tell me.' }, { think: 800 },
      { tools: [{ cat: 'read', title: 'Read signups.csv' }, { cat: 'read', title: 'Read builds.json' }] },
      { tools: [{ cat: 'edit', title: 'Created dashboard.html', detail: 'file_path: Nova/dashboard.html\ncontent:\n+ <!doctype html>\n+ <title>Launch — week 3</title>\n+ <h1>Launch — week 3</h1>\n  … 48 more lines' },
        { cat: 'show', title: 'Showed Launch — week 3' }] },
      { artifact: { title: 'Launch — week 3', kind: 'HTML', note: 'Signups, activity and builds' } },
      { say: 'Signups are up **18%** this week and every build is green. It’s also next to me on the map.' },
      { turn: '26s · $0.031' },
    ],
  },
  build: {
    agent: A.clipy, deny: '',
    steps: [
      { user: 'Build me a team to launch a website' }, { think: 800 },
      { tools: [{ cat: 'other', title: 'Looked at the team' }] },
      { say: 'Happy to. A chief to run it and two specialists:' },
      { tools: [{ cat: 'other', title: 'Proposed a team' }] },
      { proposal: { summary: 'A Launch team to plan, design and write the website', team: 'Launch', agents: [
        { name: 'Atlas', role: 'Strategy', shape: 'globe', color: '#ffb04d' }, { name: 'Pixel', role: 'Design', shape: 'braces', color: '#b9a6ff' }, { name: 'Quill', role: 'Copy', shape: 'book', color: '#7cf0c8' }] } },
      { say: 'Done, they’re on the map. Ask Atlas for a plan and he’ll hand the work to Pixel and Quill.' },
      { turn: '19s · $0.012' },
    ],
  },
};

const chatCol = $('#chat-col');
const ring = 2 * Math.PI * 8;
chatCol.innerHTML = `<header class="chat-head" id="chat-head">
    <div class="ch-top">
      <div class="ch-id"><div class="ch-name"><b id="ch-name"></b><span class="ch-crown" id="ch-crown">${svg('crown', 13)}</span><span class="wdots" id="ch-dots" hidden><i></i><i></i><i></i></span></div>
        <span class="ch-sub"><span id="ch-sub"></span><em id="ch-st"></em></span></div>
      <span class="icon-btn" title="Call (voice)">${svg('call', 15)}</span><span class="icon-btn" title="Wider chat">${svg('fit', 15)}</span><span class="icon-btn" title="More">${svg('dots', 15)}</span><span class="icon-btn" title="Close">${svg('x', 15)}</span>
    </div>
    <div class="ch-bar"><div class="toolrail">${TOOLS.map((t) => `<span class="tool-btn" title="${t.hint}">${svg(t.icon, 17)}</span>`).join('')}</div><span class="grow"></span>
      <span class="thread-chip">${svg('chat', 13)}<span class="lbl" id="thread-t">New conversation</span>${svg('chevDown', 12)}</span><span class="icon-btn" title="New conversation">${svg('plus', 15)}</span></div>
  </header>
  <div class="col-body" id="chat-log" aria-live="polite"></div>
  <div class="composer-wrap"><div class="composer" id="composer">
    <div class="cm-text" id="cm-text"></div>
    <div class="composer-bar">
      <div class="pop-host"><button type="button" class="cb-btn round" id="cb-plus" aria-label="Add" aria-expanded="false">${svg('plus', 18, 1.9)}</button></div>
      <span class="cb-btn round" title="Dictate">${svg('mic', 17)}</span><span class="cb-btn tiny" title="Dictation language">${svg('chevDown', 12, 2)}</span>
      <div class="pop-host"><button type="button" class="cb-btn txt" id="cb-mode" aria-expanded="false">${svg('check', 15, 1.7, 'cb-ico')}<span class="cb-txt" id="cb-mode-t">Edits</span></button></div>
      <span class="grow"></span>
      <span class="cb-btn txt mono" title="Model">${svg('sparkle', 15, 1.7, 'cb-ico')}<span class="cb-txt">Default</span></span>
      <span class="cb-btn txt" title="Effort: Medium">${svg('gauge', 15, 1.7, 'cb-ico')}<span class="cb-txt">Medium</span></span>
      <span class="cb-btn round" title="Context and usage"><svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="8" fill="none" stroke="var(--c-line-strong)" stroke-width="2.2"/><circle id="cb-ring" cx="11" cy="11" r="8" fill="none" stroke="var(--c-mint)" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="0 ${ring}" transform="rotate(-90 11 11)"/></svg></span>
      <span class="stop-btn" id="cb-stop" title="Stop" hidden>${svg('stop', 12, 2.4)}</span>
      <span class="send-btn" id="cb-send" aria-hidden="true">${svg('arrowUp', 16, 2.2)}</span>
    </div>
  </div></div>`;
const log = $('#chat-log'), cmText = $('#cm-text'), cbSend = $('#cb-send'), cbStop = $('#cb-stop');
mountSky($<HTMLCanvasElement>('#focus-sky'), 'brasa', true);
const chatFace = face($<HTMLCanvasElement>('#chat-face'), { shape: 'laptop', color: '#ff8a5c', size: narrow() ? 96 : 130, state: 'idle', chief: true });
let demoRun = 0, cur: Agent = A.max, ctxFrac = 0;
const always = new Set<Cat>();
let logFaces: AgentHandle[] = [];

function setChatState(s: State, label?: string) {
  chatFace.set({ state: s });
  const t = label ?? STATE_TEXT[s];
  const em = $('#ch-st'); em.textContent = ` · ${t}`; em.className = s;
  $('#ch-dots').hidden = !(s === 'work' || s === 'talk');
  const fs = $('#fa-state'); fs.style.color = stColor(s); $('i', fs).style.background = stColor(s); $('span', fs).textContent = t;
}
function setRunning(on: boolean) {
  cbStop.hidden = !on;
  if (!cmText.classList.contains('typed')) cmText.textContent = on ? `Message ${cur.name} — it’ll queue…` : `Reply to ${cur.name}…`;
}
function bumpCtx(d: number) { ctxFrac = Math.min(0.9, ctxFrac + d); $('#cb-ring').setAttribute('stroke-dasharray', `${ring * ctxFrac} ${ring}`); }
function push(html: string, cls: string, tag = 'div') {
  const d = document.createElement(tag); d.className = cls; d.innerHTML = html;
  log.insertBefore(d, working.parentNode === log ? working : null);
  log.scrollTo({ top: log.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
  return d as HTMLElement;
}
// "Working…" under the last item, with the agent's face (Chat.tsx)
const working = document.createElement('div'); working.className = 'working';
working.innerHTML = '<canvas></canvas><span class="shimmer">Working…</span>';
const workFace = face($<HTMLCanvasElement>('canvas', working), { shape: 'laptop', color: '#ff8a5c', size: 30, state: 'work' });
function showWorking(on: boolean, text = 'Working…') {
  if (on) { $('span', working).textContent = text; log.appendChild(working); workFace.set({ shape: cur.shape, color: cur.color, state: 'work' }); log.scrollTo({ top: log.scrollHeight }); }
  else working.remove();
}
function summary(items: Tool[]) {
  const c = (cat: Cat) => items.filter((i) => i.cat === cat).length;
  const parts: string[] = [];
  const n = (k: number, one: string, many: string) => k && parts.push(k === 1 ? one : many.replace('#', String(k)));
  n(c('read'), 'read 1 file', 'read # files'); n(c('edit'), 'edited 1 file', 'edited # files'); n(c('run'), 'ran 1 command', 'ran # commands');
  n(c('search'), 'did 1 search', 'did # searches'); n(c('web'), 'opened 1 page', 'opened # pages'); n(c('agent'), 'talked to 1 agent', 'talked to # agents');
  n(c('show') + c('other'), 'used 1 tool', 'used # tools');
  const s = parts.join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/** a group of tool steps (Items.tsx → ToolGroup): spinner while running, then a one-line summary you can open */
function toolGroup() {
  const el = push(`<button type="button" class="tools-head"><span class="spin"></span><span class="tools-title"></span>${svg('chevron', 13, 1.7, 'chev')}</button><div class="tools-list" hidden></div>`, 'tools');
  const items: Tool[] = [];
  const head = $('.tools-head', el), list = $('.tools-list', el);
  head.addEventListener('click', () => { list.hidden = !list.hidden; el.classList.toggle('open', !list.hidden); });
  return {
    add(t: Tool) { items.push(t); $('.tools-title', el).textContent = t.title; list.insertAdjacentHTML('beforeend', `<div class="tool"><div class="tool-head">${svg(CAT_ICON[t.cat], 13)}<span>${esc(t.title)}</span></div></div>`); },
    finish(failed = false) { head.firstElementChild!.outerHTML = svg(failed ? 'info' : 'check', 13, 1.7, failed ? 'err' : 'ok'); $('.tools-title', el).textContent = summary(items); },
    get size() { return items.length; },
  };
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
const needsOk = (t: Tool, m: Mode) => m !== 'auto' && !always.has(t.cat) && (t.cat === 'run' || (t.cat === 'edit' && m === 'ask'));
async function streamText(text: string, alive: () => boolean) {
  const d = push('<div class="md"><p></p></div>', 'asst');
  const p = $('p', d), words = text.replace(/\*\*|`/g, '').split(' ');
  for (let i = 1; i <= words.length; i++) { if (!alive()) return; p.innerHTML = `${esc(words.slice(0, i).join(' '))}<span class="caret"></span>`; log.scrollTop = log.scrollHeight; await sleep(reduce ? 0 : 28); }
  p.innerHTML = md(text);
}
function emptyState(a: Agent) {
  const d = push(`<canvas></canvas><h3>${a.central ? `Hi! I’m ${a.name}.` : `Talk to ${esc(a.name)}`}</h3><p>${a.central ? 'I run your team. Ask me for new agents, ask what’s going on, or give me work.' : esc(a.tagline)}</p>
    <div class="starters">${(a.central ? ['Build me a team to launch a website', 'What is each agent doing?', 'Why did the last job fail?'] : ['What can you do?', 'Show me what’s in your folder', 'Summarise what you did today']).map((s) => `<span>${s}</span>`).join('')}</div>`, 'empty-chat');
  logFaces.push(face($<HTMLCanvasElement>('canvas', d), { shape: a.shape, color: a.color, size: 96, state: 'idle', assemble: true }));
  return d;
}

function agentUI() {
  $('#chat-head').style.setProperty('--c', cur.color);
  $('#ch-name').textContent = cur.name; $('#ch-crown').hidden = !(cur.central || isChief(cur)); $('#ch-sub').textContent = subOf(cur);
  $('#chat-title').textContent = cur.name; $('#fa-name').textContent = cur.name;
  const role = $('#fa-role'); role.textContent = capsOf(cur); role.style.color = cur.color;
  $('#thread-t').textContent = 'New conversation';
  $('#cb-mode-t').textContent = MODES.find((m) => m.id === cur.mode)!.short;
  chatFace.set({ shape: cur.shape, color: cur.color, chief: cur.central || isChief(cur), assemble: true });
}
async function playDemo(key: string) {
  const run = ++demoRun;
  const alive = () => run === demoRun;
  const d = DEMOS[key];
  cur = d.agent; always.clear(); ctxFrac = 0; bumpCtx(0);
  logFaces.forEach((h) => h.destroy()); logFaces = [];
  closePops(); showWorking(false); log.replaceChildren();
  agentUI();
  setChatState('idle'); setRunning(false);
  const empty = emptyState(cur);
  await sleep(1400);
  for (const st of d.steps) {
    if (!alive()) return;
    if ('user' in st) {
      cmText.classList.add('typed'); cbSend.classList.add('hot');
      for (let i = 1; i <= st.user.length; i++) { if (!alive()) return; cmText.textContent = st.user.slice(0, i); await sleep(reduce ? 0 : 22); }
      await sleep(300);
      cmText.classList.remove('typed'); cbSend.classList.remove('hot');
      empty.remove();
      push(`<div class="bubble">${esc(st.user)}</div>`, 'user-msg');
      $('#thread-t').textContent = st.user.length > 60 ? `${st.user.slice(0, 59)}…` : st.user;
      setRunning(true); setChatState('work'); bumpCtx(0.08);
    } else if ('think' in st) { showWorking(true); await sleep(st.think); showWorking(false); }
    else if ('say' in st) { setChatState('talk'); showWorking(false); await streamText(st.say, alive); setChatState('work'); }
    else if ('turn' in st) { showWorking(false); push(esc(st.turn), 'turn-meta'); setRunning(false); setChatState('happy'); }
    else if ('tools' in st) {
      let g: ReturnType<typeof toolGroup> | null = null;
      for (const t of st.tools) {
        if (!alive()) return;
        g ??= toolGroup();
        g.add(t);
        let split = false;
        if (t.cat === 'run' || t.cat === 'edit') bumpCtx(0.05);
        if (needsOk(t, cur.mode)) {
          setChatState('ask'); showWorking(true, `${cur.name} is waiting for your answer`);
          const c = push(approvalHTML(cur, t.title, t.detail || ''), 'card approval pending');
          const v = await decide(c, 10000, 'allow');
          if (!alive()) return;
          c.classList.remove('pending'); if (v !== 'deny') c.classList.add('confirm-pulse');
          $('.card-k', c).textContent = 'REQUEST'; $('.card-k', c).style.color = 'var(--c-text-3)';
          $('.card-actions', c).outerHTML = `<div class="card-st" style="color:${v === 'deny' ? 'var(--c-text-3)' : 'var(--c-mint)'}">${v === 'deny' ? '✕ Denied' : v === 'always' ? '✓ Always allowed' : '✓ Allowed'}</div>`;
          showWorking(false);
          if (v === 'always') always.add(t.cat);
          if (v === 'deny') { g.finish(true); setChatState('talk'); await streamText(d.deny, alive); push('9s', 'turn-meta'); setRunning(false); setChatState('idle'); return; }
          setChatState('work'); split = true;
        } else if (always.has(t.cat) && (t.cat === 'run' || t.cat === 'edit') && cur.mode !== 'auto') {
          push(`<div class="card-k">REQUEST</div><div class="card-t">${esc(t.title)}</div><div class="card-st" style="color:var(--c-mint)">✓ Always allowed</div>`, 'card approval');
          split = true;
        }
        await sleep(reduce ? 0 : 750);
        // what comes after a request is a new group, below it (Items.tsx → group)
        if (split) { g.finish(); g = null; }
      }
      g?.finish();
    } else if ('artifact' in st) {
      const c = push(`<span class="art-ic">${svg('file', 18)}</span><span class="art-txt"><span class="art-k">${esc(cur.name)} wants to show you</span><b>${esc(st.artifact.title)}</b><span class="art-meta">${st.artifact.kind} · ${esc(st.artifact.note)}</span></span><span class="btn primary sm">View</span>`, 'card artifact', 'button');
      c.setAttribute('type', 'button');
      const art = st.artifact;
      c.addEventListener('click', () => openStage(art.title, art.kind, art.note, cur));
    } else if ('proposal' in st) {
      const p = st.proposal;
      showWorking(false); setChatState('ask');
      const c = push(`<div class="card-k">CLIPY PROPOSES</div><div class="card-t">${esc(p.summary)}</div>
        <div class="prop-agents">${p.agents.map((a) => `<div class="prop-agent"><canvas></canvas><div><b style="color:${a.color}">${a.name}</b><span>${a.role} · ${p.team}</span></div></div>`).join('')}</div>
        <div class="card-actions"><button type="button" class="btn primary" data-v="yes">Create ${p.agents.length} agents</button><button type="button" class="btn ghost" data-v="no">Not now</button></div>`, 'card proposal');
      const faces = $$<HTMLCanvasElement>('canvas', c).map((cv, i) => face(cv, { shape: p.agents[i].shape, color: p.agents[i].color, size: 46, state: 'idle', assemble: true }));
      logFaces.push(...faces);
      const v = await decide(c, 10000, 'yes');
      if (!alive()) return;
      $('.card-actions', c).outerHTML = `<div class="card-st">${v === 'no' ? 'Declined' : '✓ Created — they’re on the map'}</div>`;
      if (v === 'no') { push('6s', 'turn-meta'); setRunning(false); setChatState('idle'); return; }
      faces.forEach((f) => f.set({ state: 'happy' }));
      setChatState('work');
    }
    await sleep(reduce ? 0 : 380);
  }
  await sleep(2600);
  if (alive()) setChatState('idle');
}

// composer menus (Composer.tsx): + and the approval mode
let openPop: HTMLElement | null = null;
function closePops() { openPop?.remove(); openPop = null; $$('#cb-plus, #cb-mode').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-expanded', 'false'); }); }
function togglePop(btn: HTMLElement, html: string, cls = '') {
  const was = openPop?.dataset.for === btn.id;
  closePops();
  if (was) return;
  const p = document.createElement('div'); p.className = `cpop ${cls}`; p.dataset.for = btn.id; p.innerHTML = html;
  btn.parentElement!.appendChild(p); openPop = p; btn.classList.add('on'); btn.setAttribute('aria-expanded', 'true');
  return p;
}
const item = (icon: string, label: string, kbd = '', sub = false) => `<button type="button" class="pop-item">${svg(icon, 16)}<span>${label}</span>${kbd ? `<kbd>${kbd}</kbd>` : ''}${sub ? svg('chevron', 13) : ''}</button>`;
$('#cb-plus').addEventListener('click', (e) => {
  const p = togglePop(e.currentTarget as HTMLElement, item('attach', 'Add files or photos', 'Ctrl+U') + item('folder', 'Add folder') + item('code', 'Quick commands', '', true) + item('sliders', 'Connectors and apps') + item('sparkle', 'Add skills'));
  p?.querySelectorAll('button').forEach((b) => b.addEventListener('click', closePops));
});
$('#cb-mode').addEventListener('click', (e) => {
  const p = togglePop(e.currentTarget as HTMLElement, `<div class="pop-title">Mode</div>${MODES.map((m, i) => `<button type="button" class="pop-item two ${m.id === cur.mode ? 'cur' : ''}" data-m="${m.id}"><span><b>${m.name}</b><i>${m.desc}</i></span>${m.id === cur.mode ? svg('check', 15) : ''}<kbd>${i + 1}</kbd></button>`).join('')}`, 'wide');
  p?.querySelectorAll<HTMLButtonElement>('[data-m]').forEach((b) => b.addEventListener('click', () => {
    cur.mode = b.dataset.m as Mode; $('#cb-mode-t').textContent = MODES.find((m) => m.id === cur.mode)!.short; closePops();
  }));
});
addEventListener('pointerdown', (e) => { if (openPop && !(e.target as HTMLElement).closest('.pop-host')) closePops(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closePops(); });

// what an agent shows you (stage/Stage.tsx)
function openStage(title: string, kind: string, note: string, who: Agent) {
  const s = document.createElement('div'); s.className = 'stage-wrap app'; s.dataset.theme = 'brasa'; s.setAttribute('role', 'dialog'); s.setAttribute('aria-label', title);
  s.innerHTML = `<section class="stage"><div class="stage-head"><canvas></canvas><span class="stage-who"><b style="color:${who.color}">${esc(who.name)}</b> is showing you</span><span class="chip">${esc(title)}<em>${kind}</em></span><span class="grow"></span>
      <span class="icon-btn" title="Show in folder">${svg('folder', 15)}</span><span class="icon-btn" title="Open with the default app">${svg('external', 15)}</span><button type="button" class="btn sm">Back to the map <kbd>esc</kbd></button></div>
    <div class="stage-note">${esc(note)}</div>
    <div class="stage-body"><div class="dash"><h4>${esc(title)}</h4><p>Updated by ${esc(who.name)} from the team’s data.</p>
    <div class="dash-g"><div class="dash-c">Signups<b>2,418</b><em>+18% this week</em></div><div class="dash-c">Active today<b>612</b><em>+7%</em></div><div class="dash-c">Green builds<b>118/118</b><em>no failures</em></div></div>
    <div class="dash-c" style="margin-top:14px">Signups per day<div class="dash-bars">${[30, 42, 38, 55, 61, 74, 92].map((h, i) => `<i style="height:${h}%;animation-delay:${i * 60}ms"></i>`).join('')}</div></div></div></div></section>`;
  const fh = face($<HTMLCanvasElement>('canvas', s), { shape: who.shape, color: who.color, size: 28, state: 'talk' });
  const close = () => { fh.destroy(); s.remove(); removeEventListener('keydown', onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  s.addEventListener('click', (e) => { if (e.target === s) close(); });
  $('button', s).addEventListener('click', close);
  addEventListener('keydown', onKey);
  document.body.appendChild(s);
  $<HTMLButtonElement>('button', s).focus();
}
agentUI(); setChatState('idle'); setRunning(false);
const tabs = $$<HTMLButtonElement>('.tabs button');
let demoKey = 'approve';
tabs.forEach((t) => t.addEventListener('click', () => {
  tabs.forEach((x) => x.setAttribute('aria-selected', String(x === t)));
  demoKey = t.dataset.demo!;
  void playDemo(demoKey);
}));
whenSeen($('.app-win'), () => void playDemo(demoKey), 0.35);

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
const MAX = A.max;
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
const slots: (Sys | null)[] = [null, ...SYSTEMS];
const nS = slots.length, step = 360 / nS;
let R = 160, sel = 0, rot = 0, settled = true, dragging = false, touched = false, settleT = 0;
rev.style.setProperty('--c', MAX.color);
rev.innerHTML = `<svg class="rev-track" aria-hidden="true"></svg><div class="rev-in"><div class="rev-wheel"></div></div><canvas class="rev-face"></canvas>
  <div class="rev-name"><h2>Max</h2><div class="rev-role" style="color:${MAX.color}">CHIEF · ENGINEERING</div><div class="rev-state" style="color:var(--c-text-3)"><i style="background:var(--c-text-3)"></i>free</div></div>`;
const wheel = $('.rev-wheel', rev), track = $('.rev-track', rev) as unknown as SVGSVGElement;
face($<HTMLCanvasElement>('.rev-face', rev), { shape: MAX.shape, color: MAX.color, size: 120, state: 'idle', chief: true, assemble: true });
const chips = slots.map((s, i) => {
  const slot = document.createElement('div'); slot.className = 'rev-slot'; slot.style.transform = `rotate(${i * step}deg)`;
  slot.innerHTML = `<i class="rev-spoke"></i><button type="button" class="rev-chip ${s ? '' : 'empty'}" aria-label="${s ? `${s.label}: ${s.value} · ${s.status}` : 'Nothing open'}">${s ? svg(s.icon, 20) : '<span class="rev-gap"></span>'}<span class="rev-label"><b>${s ? s.label : 'Nothing open'}</b><i>${esc(s ? s.value : 'spin to open a system')}</i>${s ? `<u>${esc(s.status)}</u>` : ''}</span></button>`;
  wheel.appendChild(slot);
  const b = $<HTMLButtonElement>('button', slot);
  b.addEventListener('click', () => { if (dragMoved) return; touched = true; open(i === sel ? 0 : i); });
  return { slot, b, spoke: $('.rev-spoke', slot), label: $('.rev-label', slot) };
});
function sideOf(deg: number) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  if (Math.abs(s) > 0.92) return s < 0 ? 't' : 'b';
  return c >= 0 ? 'r' : 'l';
}
function drawRev() {
  wheel.style.transform = `rotate(${rot}deg)`;
  const showText = sel === 0 && settled && !dragging && revStage.clientWidth >= 560;
  chips.forEach((c, i) => {
    const a = i * step, on = i === sel;
    c.spoke.style.width = `${R - 28}px`; c.spoke.classList.toggle('on', on);
    c.b.classList.toggle('on', on);
    c.b.style.left = `${R}px`;
    c.b.style.transform = `translate(-50%, -50%) rotate(${-(a + rot)}deg) scale(${on ? 1.18 : 1})`;
    c.label.className = `rev-label side-${sideOf(a + rot)} ${showText ? 'show' : ''}`;
  });
}
function sizeRev() {
  R = clamp(revStage.clientWidth * 0.32, 112, 180);
  const S = 2 * R + 150;
  track.setAttribute('width', String(S)); track.setAttribute('height', String(S)); track.setAttribute('viewBox', `${-R - 75} ${-R - 75} ${S} ${S}`);
  track.innerHTML = `<g class="rev-dashring"><circle r="${R}" fill="none" stroke="var(--c-line-strong)" stroke-opacity=".6" stroke-width="1" stroke-dasharray="2 9"/></g><path d="M${R + 34} -7 L${R + 42} 0 L${R + 34} 7" fill="none" stroke="var(--c-text-3)" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`;
  drawRev();
}
function renderPanel() {
  const s = slots[sel];
  revPanel.innerHTML = s ? s.panel() : `<div class="kp-empty">${svg('sparkle', 26)}<p><b>Nothing open.</b> Spin the wheel, drag it, or click a system: it opens here, where the chat was.</p></div>`;
}
function open(i: number) {
  i = ((i % nS) + nS) % nS;
  const target = -i * step;
  const k = Math.round((rot - target) / 360);
  let next = target + 360 * k;
  const steps = Math.round(Math.abs(next - rot) / step);
  if (steps >= 2) next += Math.sign(next - rot) * 360;
  wheel.style.setProperty('--spin', `${steps === 0 ? 0.5 : Math.min(1.9, 0.75 + steps * 0.2 + (steps >= 2 ? 0.35 : 0))}s`);
  sel = i; rot = next; settled = false;
  drawRev(); renderPanel();
  clearTimeout(settleT); settleT = window.setTimeout(() => { settled = true; drawRev(); }, 900 + steps * 150);
}
// the wheel and the arrows skip the empty slot (only a click on it closes)
const spin = (d: number) => { let i = (((sel + d) % nS) + nS) % nS; if (i === 0) i = (((i + d) % nS) + nS) % nS; open(i); };
let lastWheel = 0;
revStage.addEventListener('wheel', (e) => {
  if (Math.abs(e.deltaY + e.deltaX) < 4) return;
  e.preventDefault(); touched = true;
  const t = Date.now(); if (t - lastWheel < 260) return; lastWheel = t;
  spin(e.deltaY + e.deltaX > 0 ? 1 : -1);
}, { passive: false });
revStage.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { touched = true; spin(1); e.preventDefault(); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { touched = true; spin(-1); e.preventDefault(); }
  else if (e.key === 'Escape') { touched = true; open(0); }
});
// drag round the agent
let drag: { a0: number; r0: number } | null = null, dragMoved = false;
const angleAt = (e: PointerEvent) => { const r = rev.getBoundingClientRect(); return (Math.atan2(e.clientY - r.top, e.clientX - r.left) * 180) / Math.PI; };
revStage.addEventListener('pointerdown', (e) => { drag = { a0: angleAt(e), r0: rot }; dragMoved = false; });
revStage.addEventListener('pointermove', (e) => {
  if (!drag) return;
  let d = angleAt(e) - drag.a0; while (d > 180) d -= 360; while (d < -180) d += 360;
  if (!dragMoved && Math.abs(d) < 6) return;
  if (!dragMoved) { dragMoved = true; dragging = true; rev.classList.add('dragging'); try { revStage.setPointerCapture(e.pointerId); } catch { /* no pointer */ } }
  rot = drag.r0 + d; drawRev();
});
const endDrag = () => {
  if (!drag) return; drag = null;
  if (dragMoved) { touched = true; dragging = false; rev.classList.remove('dragging'); open(Math.round(-rot / step)); setTimeout(() => { dragMoved = false; }, 0); }
};
revStage.addEventListener('pointerup', endDrag); revStage.addEventListener('pointercancel', endDrag);
let revOn = false;
new IntersectionObserver((es) => { revOn = es[0].isIntersecting; }).observe(revStage);
setInterval(() => { if (revOn && !touched && !document.hidden && !reduce) spin(1); }, 4200);
revStage.addEventListener('pointerleave', () => setTimeout(() => { touched = false; }, 9000));
sizeRev(); renderPanel();

// ════════════════ phone ════════════════
const phone = $('#phone');
function onPhone() {
  const r = phone.getBoundingClientRect();
  const k = clamp((innerHeight - r.top) / (innerHeight + r.height));
  phone.style.setProperty('--ry', `${(0.5 - k) * 18}deg`);
}

// ════════════════ download ════════════════
let dlIntro: Intro | null = null;
whenSeen($('#download'), () => { dlIntro ??= ClipyIntro.mount($<HTMLCanvasElement>('#dl-clip'), { cx: 0.5, cy: narrow() ? 0.3 : 0.34, frac: narrow() ? 0.32 : 0.42, still: reduce }); }, 0.15);
if (/Mac/.test(navigator.platform)) $$('.cta').forEach((c) => {
  const m = c.querySelector('[data-dl="mac"]'), w = c.querySelector('[data-dl="win"]');
  if (m && w) { m.classList.add('btn-primary'); w.classList.remove('btn-primary'); m.textContent = 'Download for macOS'; w.textContent = 'Windows'; c.prepend(m); }
});

// ════════════════ loop ════════════════
AGENTS.forEach((a) => setState(a.id, 'idle'));
placeMap();
let ticking = false;
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; onNav(); onPhone(); }); } }, { passive: true });
let rz = 0;
addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { placeMap(); sizeRev(); onNav(); }); });
const loop = (t: number) => { if (mapOn || flows.length) drawFlows(t); requestAnimationFrame(loop); };
requestAnimationFrame(loop);
onNav(); onPhone();


// Check on request so visitors can refresh the download links on a page already open.
const checkRelease = document.querySelector<HTMLButtonElement>('#check-release');
const latestVersion = document.querySelector<HTMLParagraphElement>('#latest-version');
if (checkRelease && latestVersion) checkRelease.addEventListener('click', async () => {
  checkRelease.disabled = true;
  latestVersion.textContent = 'Checking GitHub for updates…';
  try {
    const release = await latestClipyRelease();
    latestVersion.textContent = 'Latest desktop version ' + release.version;
    for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-dl="win"]')) {
      link.href = release.windows?.url ?? release.page;
    }
    for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-dl="mac"]')) link.href = release.page;
  } catch {
    latestVersion.textContent = 'Could not check GitHub. Try again or open release history.';
  } finally {
    checkRelease.disabled = false;
  }
});
