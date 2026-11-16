// Clipy — the intro site. Everything that moves here is the app's own engine:
// the bronze clip (android/…/intro.js) and the particle agents (brand/mascot).
import '../../brand/tokens.css';
import './style.css';
import '../../android/app/src/main/assets/intro.js';
import { mountAgent } from '../../brand/mascot/clipy-particles.js';

type Intro = { stop: () => void };
type AgentHandle = { set(p: Record<string, unknown>): void; destroy(): void };
type State = 'idle' | 'work' | 'talk' | 'ask' | 'sleep' | 'happy' | 'stalled';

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

const ICON: Record<string, string> = {
  screen: 'M3.5 5h17v11h-17z M9 20h6 M12 16v4',
  folder: 'M3.5 6.5a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z',
  file: 'M6 3.5h8l4 4v13H6z M14 3.5v4h4',
  edit: 'M14.5 5.5l4 4L9 19H5v-4z M12.5 7.5l4 4',
  diff: 'M8 4.5v7 M4.5 8h7 M13 15.5h7 M4.5 20h15',
  terminal: 'M4 5.5h16v13H4z M7.5 10l2.5 2-2.5 2 M12 14.5h4',
  globe: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M3.5 12h17 M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z',
  phone: 'M7.5 3.5h9v17h-9z M11 17.5h2',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M20 20l-4.8-4.8',
  sparkle: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z',
  call: 'M7 3.8h3l1.3 4-2.1 1.5a11.5 11.5 0 0 0 5.5 5.5l1.5-2.1 4 1.3v3a2 2 0 0 1-2.2 2A15.8 15.8 0 0 1 5 6a2 2 0 0 1 2-2.2z',
  chat: 'M4.5 5.5h15v10h-9l-4.5 3.5v-3.5h-1.5z',
  home: 'M4.5 11 12 4.5l7.5 6.5v8.5h-5v-5h-5v5h-5z',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M12 3v2.5 M12 18.5V21 M3 12h2.5 M18.5 12H21 M5.6 5.6l1.8 1.8 M16.6 16.6l1.8 1.8 M5.6 18.4l1.8-1.8 M16.6 7.4l1.8-1.8',
  crown: 'M4 17l1.5-9 4.5 4 2-6 2 6 4.5-4L20 17z',
};
const svg = (k: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;

const STATE_TEXT: Record<State, string> = { idle: 'free', work: 'working', talk: 'replying', ask: 'needs you', sleep: 'asleep', happy: 'done', stalled: 'stopped' };

// ════════════════ hero ════════════════
const og = new URLSearchParams(location.search).has('og');
if (og) document.body.classList.add('og');
const heroClip = () => ClipyIntro.mount($<HTMLCanvasElement>('#hero-clip'), narrow()
  ? { cx: 0.5, cy: 0.25, frac: 0.34, still: reduce }
  : { cx: 0.74, cy: 0.5, frac: og ? 0.8 : 0.66, still: reduce || og });
heroClip();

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

// ════════════════ reveal ════════════════
for (const el of $$('.sec-head, .map, .work, .rev-stage, .rev-panel, .pocket-copy, .phone-wrap, .engine, .priv, .dl-copy, .strip')) el.classList.add('reveal');
for (const g of $$('.grid3, .engines')) [...g.children].forEach((c, i) => { c.classList.add('reveal'); (c as HTMLElement).style.setProperty('--d', `${i * 0.08}s`); });
const rio = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
$$('.reveal').forEach((el) => rio.observe(el));
const whenSeen = (el: Element, fn: () => void, threshold = 0.25) => {
  const o = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); fn(); } }, { threshold });
  o.observe(el);
};

// ════════════════ the map ════════════════
interface Node { id: string; name: string; role: string; tag: string; shape: string; color: string; team?: string; chief?: boolean; central?: boolean; engine: string;
  el?: HTMLButtonElement; label?: HTMLSpanElement; h?: AgentHandle; x?: number; y?: number; state: State; badge?: number }
const TEAMS = [
  { id: 'eng', name: 'ENGINEERING', color: '#ff8a5c', at: [0.2, 0.36], m: [0.255, 0.24] },
  { id: 'res', name: 'RESEARCH', color: '#7db4ff', at: [0.8, 0.36], m: [0.745, 0.24] },
  { id: 'per', name: 'PERSONAL', color: '#c6e86b', at: [0.5, 0.775], m: [0.5, 0.76] },
] as const;
const NODES: Node[] = [
  { id: 'clipy', name: 'Clipy', role: 'Your central agent', tag: 'I organise the team and help when something goes wrong.', shape: 'clip', color: '#e6e8eb', central: true, engine: 'Claude Code · Opus', state: 'idle' },
  { id: 'max', name: 'Max', role: 'Engineer', tag: 'Direct. Hates red builds.', shape: 'laptop', color: '#ff8a5c', team: 'eng', chief: true, engine: 'Claude Code · Sonnet', state: 'idle' },
  { id: 'iris', name: 'Iris', role: 'Testing and review', tag: 'Finds the bug before you do.', shape: 'braces', color: '#ff8a94', team: 'eng', engine: 'OpenCode · DeepSeek', state: 'idle' },
  { id: 'nova', name: 'Nova', role: 'Researcher', tag: 'Curious, always cites sources.', shape: 'lens', color: '#7db4ff', team: 'res', chief: true, engine: 'Claude Code · Opus', state: 'idle' },
  { id: 'memo', name: 'Memo', role: 'Notes and summaries', tag: 'Turns chaos into lists.', shape: 'doc', color: '#7cf0c8', team: 'res', engine: 'OpenCode · free model', state: 'sleep' },
  { id: 'mila', name: 'Mila', role: 'Personal assistant', tag: 'Handles the day to day.', shape: 'mail', color: '#c6e86b', team: 'per', chief: true, engine: 'Claude Code · Haiku', state: 'idle' },
];
const N = Object.fromEntries(NODES.map((n) => [n.id, n])) as Record<string, Node>;
const map = $('#map'), nodesEl = $('#map-nodes'), linesEl = $('#map-lines') as unknown as SVGSVGElement, flowsCv = $<HTMLCanvasElement>('#map-flows');
const card = document.createElement('div'); card.className = 'node-card'; map.appendChild(card);
let cardFor: Node | null = null;

function placeMap() {
  const W = map.clientWidth, H = map.clientHeight, small = W < 640;
  const size = small ? 66 : 118, big = small ? 104 : 168, spread = small ? 34 : 74;
  for (const t of TEAMS) {
    const [fx, fy] = small ? t.m : t.at;
    const members = NODES.filter((n) => n.team === t.id);
    members.forEach((n, i) => {
      const off = members.length === 1 ? 0 : (i === 0 ? -1 : 1) * spread;
      n.x = fx * W + off; n.y = fy * H + (members.length === 1 ? 0 : i === 0 ? -8 : 10);
    });
  }
  N.clipy.x = W / 2; N.clipy.y = H * (small ? 0.5 : 0.44);
  for (const n of NODES) {
    const s = n.central ? big : size;
    if (!n.el) {
      const b = document.createElement('button');
      b.className = 'node'; b.type = 'button'; b.setAttribute('aria-label', `${n.name}, ${n.role}`);
      const c = document.createElement('canvas');
      const nm = document.createElement('b'); nm.innerHTML = `${esc(n.name)}${n.chief ? `<svg viewBox="0 0 24 24" aria-label="chief"><path d="${ICON.crown}"/></svg>` : ''}`;
      const lb = document.createElement('span');
      b.append(c, nm, lb);
      nodesEl.appendChild(b);
      n.el = b; n.label = lb;
      n.h = face(c, { shape: n.shape, color: n.color, size: s, state: n.state, chief: !!n.chief, assemble: true });
      b.addEventListener('mouseenter', () => showCard(n));
      b.addEventListener('mouseleave', () => hideCard());
      b.addEventListener('focus', () => showCard(n));
      b.addEventListener('blur', () => hideCard());
      b.addEventListener('click', () => onNodeClick(n));
      setState(n, n.state);
    } else n.h!.set({ size: s });
    n.el.style.left = `${n.x}px`; n.el.style.top = `${n.y}px`;
  }
  // lines + team rings
  const lines: string[] = [];
  for (const t of TEAMS) {
    const ms = NODES.filter((n) => n.team === t.id);
    const cx = ms.reduce((a, n) => a + n.x!, 0) / ms.length, cy = ms.reduce((a, n) => a + n.y!, 0) / ms.length;
    const r = (small ? 46 : 84) + (ms.length > 1 ? (small ? 28 : 58) : 0);
    lines.push(`<line x1="${N.clipy.x}" y1="${N.clipy.y}" x2="${cx}" y2="${cy}"/>`);
    lines.push(`<circle cx="${cx}" cy="${cy}" r="${r}" stroke="${t.color}"/>`);
    lines.push(`<text x="${cx}" y="${cy - r - 10}" fill="${t.color}">${t.name}</text>`);
  }
  linesEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
  linesEl.innerHTML = lines.join('');
  const dpr = Math.min(2, devicePixelRatio || 1);
  flowsCv.width = W * dpr; flowsCv.height = H * dpr;
}

function setState(n: Node, s: State, label?: string) {
  n.state = s;
  n.h?.set({ state: s });
  if (n.label) {
    n.label.textContent = label ?? (n.central && s === 'idle' ? 'you · centre' : STATE_TEXT[s]);
    n.label.className = s === 'work' || s === 'talk' ? 'work' : s === 'ask' ? 'ask' : '';
  }
  if (cardFor === n) showCard(n);
}
function setBadge(n: Node, k: number) {
  n.badge = k;
  n.el?.querySelector('.badge')?.remove();
  if (k > 0) { const b = document.createElement('i'); b.className = 'badge'; b.textContent = String(k); n.el?.appendChild(b); }
}
function showCard(n: Node) {
  cardFor = n;
  const hint = n.state === 'ask' ? '<i style="color:var(--amber)">Click to approve</i>' : '';
  card.innerHTML = `<b style="color:${n.color}">${esc(n.name)}</b><i>${esc(n.role)}${n.chief ? ' · chief' : ''}</i>${esc(n.tag)}<i style="margin-top:8px">${esc(n.engine)}</i>${hint}`;
  const below = n.y! < map.clientHeight * 0.55;
  card.style.left = `${clamp(n.x!, 130, map.clientWidth - 130)}px`;
  card.style.top = below ? `${n.y! + 70}px` : `${n.y! - 190}px`;
  card.classList.add('on');
}
function hideCard() { cardFor = null; card.classList.remove('on'); }
function kick(n: Node) { n.h?.set({ kick: performance.now() }); }

// flows: a swarm of light carrying a label down the line
interface Flow { a: Node; b: Node; t0: number; dur: number; color: string; pill: HTMLDivElement; done: () => void }
const flows: Flow[] = [];
function flow(a: Node, b: Node, label: string, color = a.color): Promise<void> {
  return new Promise((done) => {
    const pill = document.createElement('div');
    pill.className = 'flow-pill'; pill.textContent = label; pill.style.color = color;
    map.appendChild(pill);
    flows.push({ a, b, t0: performance.now(), dur: reduce ? 10 : 1500, color, pill, done });
  });
}
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function drawFlows(now: number) {
  const ctx = flowsCv.getContext('2d')!;
  const dpr = flowsCv.width / Math.max(1, map.clientWidth);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, map.clientWidth, map.clientHeight);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = flows.length - 1; i >= 0; i--) {
    const f = flows[i];
    const k = clamp((now - f.t0) / f.dur);
    const ax = f.a.x!, ay = f.a.y!, bx = f.b.x!, by = f.b.y!;
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const head = easeIO(k);
    const [r, g, bl] = hex(f.color);
    for (let j = 0; j < 46; j++) {
      const lag = j / 46 * 0.22;
      const p = clamp(head - lag);
      if (p <= 0 || (k >= 1 && p >= 1)) continue;
      const wob = Math.sin(j * 12.9 + now / 120) * (2.5 + j * 0.16) * Math.sin(p * Math.PI);
      const x = ax + dx * p + nx * wob, y = ay + dy * p + ny * wob;
      const a = (1 - j / 46) * 0.9 * Math.sin(Math.min(1, p * 6) * Math.PI / 2);
      ctx.fillStyle = `rgba(${r},${g},${bl},${a})`;
      ctx.beginPath(); ctx.arc(x, y, j === 0 ? 3.2 : 1.6 - j / 60, 0, 7); ctx.fill();
    }
    const gx = ax + dx * head, gy = ay + dy * head;
    const grd = ctx.createRadialGradient(gx, gy, 0, gx, gy, 26);
    grd.addColorStop(0, `rgba(${r},${g},${bl},0.35)`); grd.addColorStop(1, `rgba(${r},${g},${bl},0)`);
    ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(gx, gy, 26, 0, 7); ctx.fill();
    f.pill.style.left = `${gx}px`; f.pill.style.top = `${gy}px`;
    f.pill.style.opacity = String(k > 0.85 ? (1 - k) / 0.15 : 1);
    if (k >= 1) { f.pill.remove(); flows.splice(i, 1); kick(f.b); f.done(); }
  }
  ctx.globalCompositeOperation = 'source-over';
}

// scripted asks
let busy = false;
const chipsEl = $('#map-chips');
const SCRIPTS: { label: string; run: () => Promise<void> }[] = [
  { label: 'Research MCP for me', run: async () => {
    setState(N.clipy, 'talk', 'asking Nova');
    await flow(N.clipy, N.nova, 'Research MCP', '#e6e8eb');
    setState(N.clipy, 'idle'); setState(N.nova, 'work', 'reading 4 sources');
    await sleep(1600);
    setState(N.nova, 'work', 'writing notes');
    setState(N.memo, 'idle');
    await flow(N.nova, N.memo, 'Summarise my notes');
    setState(N.nova, 'idle'); setState(N.memo, 'work', 'summary.md');
    await sleep(1800);
    await flow(N.memo, N.clipy, '3-line summary');
    setState(N.memo, 'happy'); setState(N.clipy, 'happy', 'summary ready');
    await sleep(2200);
    setState(N.memo, 'idle'); setState(N.clipy, 'idle');
  } },
  { label: 'Fix the failing build', run: async () => {
    setState(N.clipy, 'talk', 'asking Max');
    await flow(N.clipy, N.max, 'Fix the build', '#e6e8eb');
    setState(N.clipy, 'idle');
    for (let k = 48; k <= 118; k += 14) { setState(N.max, 'work', `testing · ${Math.min(k, 118)}/118`); await sleep(380); }
    await flow(N.max, N.iris, 'Review the fix');
    setState(N.max, 'idle'); setState(N.iris, 'work', 'reviewing diff');
    await sleep(1500);
    setState(N.iris, 'ask', 'needs you'); setBadge(N.iris, 1);
    await Promise.race([new Promise<void>((r) => { approveIris = r; }), sleep(6000)]);
    approveIris = null; setBadge(N.iris, 0);
    setState(N.iris, 'work', 'npm run build');
    await sleep(1200);
    setState(N.iris, 'happy', '118/118 green'); setState(N.max, 'happy');
    await sleep(2200);
    setState(N.iris, 'idle'); setState(N.max, 'idle');
  } },
  { label: 'Plan my Friday', run: async () => {
    setState(N.clipy, 'talk', 'asking Mila');
    await flow(N.clipy, N.mila, 'Plan Friday', '#e6e8eb');
    setState(N.clipy, 'idle'); setState(N.mila, 'work', 'checking calendar');
    await sleep(1700);
    setState(N.mila, 'work', 'drafting 2 emails');
    await sleep(1500);
    await flow(N.mila, N.clipy, '3 free slots');
    setState(N.mila, 'happy', 'Friday planned'); setState(N.clipy, 'happy');
    await sleep(2200);
    setState(N.mila, 'idle'); setState(N.clipy, 'idle');
  } },
  { label: 'Morning stand-up', run: async () => {
    setState(N.clipy, 'talk', 'stand-up');
    await Promise.all([flow(N.clipy, N.max, 'Stand-up', '#e6e8eb'), flow(N.clipy, N.nova, 'Stand-up', '#e6e8eb'), flow(N.clipy, N.mila, 'Stand-up', '#e6e8eb')]);
    for (const n of [N.max, N.nova, N.mila]) setState(n, 'talk');
    await sleep(1500);
    await Promise.all([flow(N.max, N.clipy, 'build green'), flow(N.nova, N.clipy, '2 reports'), flow(N.mila, N.clipy, '4 meetings')]);
    for (const n of [N.max, N.nova, N.mila]) setState(n, 'idle');
    setState(N.clipy, 'happy', 'stand-up sent');
    await sleep(2000); setState(N.clipy, 'idle');
  } },
];
let approveIris: (() => void) | null = null;
function onNodeClick(n: Node) {
  kick(n);
  if (n === N.iris && approveIris) approveIris();
  if (n === N.memo && n.state === 'sleep') setState(n, 'idle');
}
async function runScript(i: number) {
  if (busy) return;
  busy = true;
  $$<HTMLButtonElement>('button', chipsEl).forEach((b) => (b.disabled = true));
  try { await SCRIPTS[i].run(); } finally {
    busy = false;
    $$<HTMLButtonElement>('button', chipsEl).forEach((b) => (b.disabled = false));
  }
}
SCRIPTS.forEach((s, i) => {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = s.label;
  b.addEventListener('click', () => void runScript(i));
  chipsEl.appendChild(b);
});
for (const b of $$<HTMLButtonElement>('.map-themes button')) b.addEventListener('click', () => {
  map.dataset.theme = b.dataset.theme;
  $$('.map-themes button').forEach((x) => x.classList.toggle('on', x === b));
});

let mapOn = false;
new IntersectionObserver((es) => { mapOn = es[0].isIntersecting; }).observe(map);
whenSeen(map, async () => { await sleep(900); void runScript(0); }, 0.45);
// idle life: every so often someone passes something along by themselves
setInterval(() => {
  if (!mapOn || busy || document.hidden || reduce) return;
  const pairs: [string, string, string][] = [['max', 'iris', 'Review PR #42'], ['nova', 'memo', 'Clip this'], ['iris', 'max', 'Found a flaky test'], ['mila', 'clipy', 'Reminder · 15:00']];
  const [a, b, l] = pairs[Math.floor(Math.random() * pairs.length)];
  void flow(N[a], N[b], l);
}, 7000);

// ════════════════ conversations ════════════════
type Step =
  | { user: string } | { typing: number } | { say: string } | { tool: [string, string, string?] }
  | { state: State } | { approval: { title: string; cmd: string } } | { artifact: { title: string; file: string } }
  | { proposal: { summary: string; agents: [string, string, string][] } } | { wait: number };
const DEMOS: Record<string, { agent: { name: string; role: string; shape: string; color: string; team: string }; steps: Step[] }> = {
  approve: {
    agent: { name: 'Max', role: 'Engineer', shape: 'laptop', color: '#ff8a5c', team: 'Engineering' },
    steps: [
      { user: 'The build is red again. Can you fix it?' }, { state: 'talk' }, { typing: 900 },
      { say: 'On it — running the tests first.' }, { state: 'work' },
      { tool: ['terminal', 'Ran <code>npm test</code>', '2 failing'] }, { wait: 500 },
      { tool: ['file', 'Read <code>src/auth.ts</code>'] }, { wait: 400 },
      { tool: ['edit', 'Edited <code>src/auth.ts</code>', '+3 −1'] }, { wait: 500 },
      { approval: { title: 'Run the production build', cmd: '$ npm run build' } },
      { tool: ['terminal', 'Ran <code>npm run build</code>', '✓'] }, { state: 'talk' }, { typing: 800 },
      { say: 'Fixed. The token check compared seconds with milliseconds, so every session looked expired. <b>118 of 118</b> tests pass now.' }, { state: 'happy' },
    ],
  },
  show: {
    agent: { name: 'Nova', role: 'Researcher', shape: 'lens', color: '#7db4ff', team: 'Research' },
    steps: [
      { user: 'How is the launch going? Show me, don’t tell me.' }, { state: 'work' }, { typing: 700 },
      { tool: ['file', 'Read <code>signups.csv</code>'] }, { wait: 400 },
      { tool: ['search', 'Searched “week 3 retention”'] }, { wait: 400 },
      { tool: ['edit', 'Created <code>dashboard.html</code>'] }, { wait: 500 },
      { artifact: { title: 'Launch — week 3', file: 'dashboard.html' } }, { state: 'talk' }, { typing: 700 },
      { say: 'Signups are up <b>18%</b> this week and every build is green. I put it on the map next to me — open it whenever.' }, { state: 'happy' },
    ],
  },
  build: {
    agent: { name: 'Clipy', role: 'Your central agent', shape: 'clip', color: '#e6e8eb', team: 'Centre' },
    steps: [
      { user: 'Build me a team to launch a website.' }, { state: 'talk' }, { typing: 1100 },
      { say: 'Happy to. Here’s who I’d bring in — a chief to run it and two specialists:' },
      { proposal: { summary: 'A Launch team: strategy, design and copy', agents: [['Atlas', 'Chief · strategy', '#ffb04d'], ['Pixel', 'Design', '#ff8a94'], ['Quill', 'Copy', '#7cf0c8']] } },
      { state: 'talk' }, { typing: 700 },
      { say: 'Done — they’re on the map. Ask <b>@Atlas</b> for a plan and the team will split the work.' }, { state: 'happy' },
    ],
  },
};
const log = $('#chat-log'), composer = $('.composer'), composerText = $('#composer-text');
const chatFace = face($<HTMLCanvasElement>('#chat-face'), { shape: 'laptop', color: '#ff8a5c', size: 132, state: 'idle' });
let demoRun = 0;

function setChatState(s: State) {
  chatFace.set({ state: s });
  const em = $('#chat-state'); em.textContent = STATE_TEXT[s]; em.className = s === 'work' || s === 'talk' ? 'work' : s === 'ask' ? 'ask' : '';
}
function push(html: string, cls: string) {
  const d = document.createElement('div'); d.className = cls; d.innerHTML = html;
  log.appendChild(d); log.scrollTo({ top: log.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
  return d;
}
async function playDemo(key: string) {
  const run = ++demoRun;
  const alive = () => run === demoRun;
  const d = DEMOS[key];
  log.replaceChildren();
  $('#chat-name').textContent = d.agent.name; $('#chat-role').textContent = d.agent.role;
  $('#chat-title').textContent = `${d.agent.name} · ${d.agent.team}`;
  chatFace.set({ shape: d.agent.shape, color: d.agent.color, assemble: true });
  setChatState('idle');
  composerText.textContent = `Message ${d.agent.name}…`; composerText.className = ''; composer.classList.remove('hot');
  await sleep(700);
  for (const st of d.steps) {
    if (!alive()) return;
    if ('user' in st) {
      composerText.className = 'typed'; composer.classList.add('hot');
      for (let i = 1; i <= st.user.length; i++) { if (!alive()) return; composerText.textContent = st.user.slice(0, i); await sleep(reduce ? 0 : 22); }
      await sleep(300);
      composerText.textContent = `Message ${d.agent.name}…`; composerText.className = ''; composer.classList.remove('hot');
      push(esc(st.user), 'msg user');
    } else if ('typing' in st) {
      const t = push('<span class="typing"><i></i><i></i><i></i></span>', 'msg agent');
      await sleep(st.typing); t.remove();
    } else if ('say' in st) push(`<p>${st.say}</p>`, 'msg agent');
    else if ('state' in st) setChatState(st.state);
    else if ('wait' in st) await sleep(st.wait);
    else if ('tool' in st) {
      const [ic, text, ok] = st.tool;
      push(`${svg(ic)}<span>${text}</span>${ok ? `<span class="ok">${ok}</span>` : ''}`, 'tool');
      await sleep(350);
    } else if ('approval' in st) {
      setChatState('ask');
      const c = push(`<div class="card-k">${d.agent.name.toUpperCase()} NEEDS YOU</div><div class="card-t">${esc(st.approval.title)}</div><pre>${esc(st.approval.cmd)}</pre>
        <div class="card-acts"><button class="primary" data-v="allow">Allow</button><button data-v="always">Always allow</button><button data-v="deny">Deny</button></div>`, 'card ask');
      const v = await ask(c, 9000, 'allow');
      if (!alive()) return;
      c.classList.remove('ask'); c.classList.add('pulse');
      $('.card-acts', c).outerHTML = v === 'deny' ? '<div class="card-done no">✕ Denied</div>' : `<div class="card-done">✓ ${v === 'always' ? 'Always allowed' : 'Allowed'}</div>`;
      if (v === 'deny') { setChatState('talk'); await sleep(600); push('<p>No problem — I left the fix in place and skipped the build. Say the word when you want it.</p>', 'msg agent'); setChatState('idle'); return; }
      setChatState('work');
    } else if ('artifact' in st) {
      const c = push(`<div class="art"><span class="art-th"></span><div><small>${d.agent.name} wants to show you · HTML</small><b>${esc(st.artifact.title)}</b></div></div>
        <div class="card-acts"><button class="primary" data-v="view">View</button></div>`, 'card');
      $('button', c).addEventListener('click', () => openStage(st.artifact.title, st.artifact.file, d.agent.name));
    } else if ('proposal' in st) {
      const c = push(`<div class="card-k">CLIPY PROPOSES</div><div class="card-t">${esc(st.proposal.summary)}</div>
        <div class="chips-row">${st.proposal.agents.map(([n, r, col]) => `<span style="color:${col}"><i></i>${n} <em style="color:var(--text-3);font-style:normal">${r}</em></span>`).join('')}</div>
        <div class="card-acts"><button class="primary" data-v="yes">Create 3 agents</button><button data-v="no">Not now</button></div>`, 'card');
      setChatState('ask');
      const v = await ask(c, 9000, 'yes');
      if (!alive()) return;
      c.classList.add('pulse');
      $('.card-acts', c).outerHTML = v === 'no' ? '<div class="card-done no">Declined</div>' : '<div class="card-done">✓ Created — they’re on the map</div>';
      if (v === 'no') { setChatState('idle'); return; }
    }
    await sleep(reduce ? 0 : 420);
  }
  await sleep(2600);
  if (alive()) setChatState('idle');
}
function ask(c: HTMLElement, auto: number, def: string): Promise<string> {
  return new Promise((res) => {
    let done = false;
    const finish = (v: string) => { if (done) return; done = true; res(v); };
    $$<HTMLButtonElement>('button[data-v]', c).forEach((b) => b.addEventListener('click', () => finish(b.dataset.v!)));
    setTimeout(() => finish(def), auto);
  });
}
function openStage(title: string, file: string, who: string) {
  const s = document.createElement('div'); s.className = 'stage'; s.setAttribute('role', 'dialog'); s.setAttribute('aria-label', title);
  s.innerHTML = `<div class="stage-win"><div class="stage-bar"><span><b>${esc(who)}</b> is showing you · ${esc(file)}</span><button type="button">Back <kbd>esc</kbd></button></div>
    <div class="dash"><h4>${esc(title)}</h4><p>Updated by ${esc(who)} from the team’s data.</p>
    <div class="dash-g"><div class="dash-c">Signups<b>2,418</b><em>+18% this week</em></div><div class="dash-c">Active today<b>612</b><em>+7%</em></div><div class="dash-c">Green builds<b>118/118</b><em>no failures</em></div></div>
    <div class="dash-c" style="margin-top:14px">Signups per day<div class="dash-bars">${[30, 42, 38, 55, 61, 74, 92].map((h, i) => `<i style="height:${h}%;animation-delay:${i * 60}ms"></i>`).join('')}</div></div></div></div>`;
  const close = () => { s.remove(); removeEventListener('keydown', onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  s.addEventListener('click', (e) => { if (e.target === s) close(); });
  $('button', s).addEventListener('click', close);
  addEventListener('keydown', onKey);
  document.body.appendChild(s);
  $<HTMLButtonElement>('button', s).focus();
}
const tabs = $$<HTMLButtonElement>('.tabs button');
let demoKey = 'approve';
tabs.forEach((t) => t.addEventListener('click', () => {
  tabs.forEach((x) => x.setAttribute('aria-selected', String(x === t)));
  demoKey = t.dataset.demo!;
  void playDemo(demoKey);
}));
whenSeen($('.app-win'), () => void playDemo(demoKey), 0.35);

// ════════════════ the revolver ════════════════
const SYSTEMS = [
  { k: 'screen', l: 'Screen', h: 'The computer it works on', p: 'Watch the screen live — view only. Nothing is recorded and it’s off until you turn it on.',
    b: '<div class="rp-screen"><span class="rp-live">LIVE</span><span class="w" style="left:8%;top:16%;width:46%;height:56%"></span><span class="w" style="left:44%;top:30%;width:48%;height:58%"></span><span class="cursor"></span></div>' },
  { k: 'folder', l: 'Files', h: 'Nova’s folder', p: 'Every agent works inside its own folder unless you allow more. Browse it, open anything.',
    b: rows([['folder', 'interviews', '12 files'], ['file', 'sources.md', '2 KB'], ['file', 'report-2026.pdf', '1.4 MB'], ['file', 'summary.md', 'just now'], ['file', 'pricing.csv', '18 KB']]) },
  { k: 'edit', l: 'Editor', h: 'summary.md', p: 'A real editor, right next to the agent. Change a line and it picks up from there.',
    b: '<pre class="rp-code"><span class="k"># </span>Launch research — week 3\n\n<span class="c">## What people said</span>\n- Setup in <span class="s">under 2 minutes</span> (9 of 12)\n- Want the phone app <span class="s">first</span>\n- Price is fine at <span class="s">$0</span> 😄\n\n<span class="c">## Next</span>\n- Interview 5 more teams</pre>' },
  { k: 'diff', l: 'Changes', h: '“Summarise the interviews”', p: 'What changed in the files, grouped by what you asked — before and after, with undo.',
    b: '<pre class="rp-code"><span class="c">summary.md</span>\n<span class="del">- Setup is slow for most people</span><span class="add">+ Setup in under 2 minutes (9 of 12)</span><span class="add">+ Want the phone app first</span>  ## Next</pre>' },
  { k: 'terminal', l: 'Commands', h: 'What it ran', p: 'Every command, when it ran and what came back. Tap one to jump to that moment in the chat.',
    b: rows([['terminal', '<code>rg "pricing" interviews/</code>', '09:41'], ['terminal', '<code>python tally.py</code>', '09:42'], ['terminal', '<code>pandoc report.md -o report.pdf</code>', '09:44'], ['terminal', '<code>git commit -m "week 3"</code>', '09:45']]) },
  { k: 'globe', l: 'Browser', h: 'Pages it opened', p: 'Sources it read, with the exact page — so you can check its work.',
    b: '<div class="rp-browser"><div class="rp-url">◀ ▶<span>modelcontextprotocol.io/introduction</span></div><div class="rp-page"><h5>Model Context Protocol</h5><p>An open protocol that lets apps give context to language models.</p><i style="width:92%"></i><i style="width:78%"></i><i style="width:85%"></i></div></div>' },
  { k: 'phone', l: 'Phone', h: 'Android emulator', p: 'A real Android phone, in the panel. Agents can install and test your app; you can tap along.',
    b: '<div class="rp-droid"><div class="droid"><b>9:41</b><i style="left:18px;top:200px"></i><i style="left:60px;top:200px"></i><i style="left:102px;top:200px"></i><i style="left:18px;top:244px"></i><i style="left:60px;top:244px;background:#ffb04d"></i></div></div>' },
];
function rows(r: [string, string, string][]) { return r.map(([i, t, m]) => `<div class="rp-row">${svg(i)}<b>${t}</b><em>${m}</em></div>`).join(''); }
const ring = $('#rev-ring'), panel = $('#rev-panel'), revStage = $('.rev-stage');
const revFace = face($<HTMLCanvasElement>('#rev-face'), { shape: 'lens', color: '#7db4ff', size: 150, state: 'work', chief: true });
const sysEls = SYSTEMS.map((s, i) => {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'sys';
  b.setAttribute('aria-label', s.l);
  b.innerHTML = `${svg(s.k)}<span class="sys-l">${s.l}</span>`;
  b.addEventListener('click', () => { touched = true; spinTo(i); });
  ring.appendChild(b);
  return b;
});
let active = 0, angle = 0, target = 0, touched = false;
const STEP = (Math.PI * 2) / SYSTEMS.length;
function spinTo(i: number) {
  const n = SYSTEMS.length;
  let d = ((i - active) % n + n) % n; if (d > n / 2) d -= n;
  active = ((i % n) + n) % n; target += d * STEP;
  sysEls.forEach((e, k) => e.classList.toggle('on', k === active));
  const s = SYSTEMS[active];
  panel.innerHTML = `<div class="rp-head"><small>${s.l.toUpperCase()}</small><h3>${s.h}</h3><p>${s.p}</p></div><div class="rp-body">${s.b}</div>`;
  revFace.set({ kick: performance.now() });
}
function drawRing() {
  angle += (target - angle) * (reduce ? 1 : 0.12);
  const R = revStage.clientWidth * 0.41, c = revStage.clientWidth / 2;
  sysEls.forEach((e, k) => {
    const a = k * STEP - angle; // the open system sits on the right, like the app
    e.style.left = `${c + Math.cos(a) * R}px`; e.style.top = `${c + Math.sin(a) * R}px`;
  });
}
$('#rev-prev').addEventListener('click', () => { touched = true; spinTo(active - 1); });
$('#rev-next').addEventListener('click', () => { touched = true; spinTo(active + 1); });
let wheelAcc = 0;
revStage.addEventListener('wheel', (e) => {
  if (Math.abs(e.deltaY) < 2) return;
  e.preventDefault(); touched = true; wheelAcc += e.deltaY;
  if (Math.abs(wheelAcc) > 60) { spinTo(active + Math.sign(wheelAcc)); wheelAcc = 0; }
}, { passive: false });
let dragX: number | null = null;
revStage.addEventListener('pointerdown', (e) => { dragX = e.clientX; });
addEventListener('pointerup', (e) => { if (dragX !== null && Math.abs(e.clientX - dragX) > 30) { touched = true; spinTo(active + (e.clientX < dragX ? 1 : -1)); } dragX = null; });
spinTo(0);
let revOn = false;
new IntersectionObserver((es) => { revOn = es[0].isIntersecting; }).observe(revStage);
setInterval(() => { if (revOn && !touched && !document.hidden) spinTo(active + 1); }, 3800);
// sem rato por um bocado: volta a girar sozinho
revStage.addEventListener('pointerleave', () => setTimeout(() => { touched = false; }, 8000));

// ════════════════ phone ════════════════
const phScreen = $('#ph-screen');
phScreen.innerHTML = `<div class="ph">
  <div class="ph-top"><span class="ph-av">A</span><span class="ph-search">Search agents</span></div>
  <h4 id="ph-title">Someone needs you</h4><span class="ph-pc">Connected to Ana’s PC</span>
  <div class="ph-acts"><span>${svg('call')}Talk</span><span>${svg('chat')}Write</span><span>${svg('screen')}Screen</span></div>
  <div class="ph-need" id="ph-need"><i>!</i><div><b>Iris · Run the build</b><em>npm run build</em></div><button type="button" id="ph-allow">Allow</button></div>
  <div class="ph-list"><h5>Agents · 6</h5>${['max', 'iris', 'nova'].map((id) => `<div class="ph-row"><canvas data-id="${id}"></canvas><div><b>${N[id].name}</b><span data-st="${id}">${N[id].role}</span></div></div>`).join('')}</div>
  <div class="ph-tabs"><span class="on">${svg('home')}Home</span><span>${svg('eye')}Shown</span><span>${svg('gear')}Settings</span></div>
</div>`;
const phFaces = Object.fromEntries($$<HTMLCanvasElement>('canvas[data-id]', phScreen).map((c) => [c.dataset.id!, face(c, { shape: N[c.dataset.id!].shape, color: N[c.dataset.id!].color, size: 40, state: c.dataset.id === 'iris' ? 'ask' : 'idle' })]));
const phSt = (id: string, t: string, work = false) => { const s = $(`[data-st="${id}"]`, phScreen); s.textContent = t; s.className = work ? 'work' : ''; };
phSt('iris', 'needs you'); phSt('max', 'testing · 112/118', true); phFaces.max.set({ state: 'work' });
let phDone = false;
const phAllow = () => {
  if (phDone) return; phDone = true;
  $('#ph-need').classList.add('gone');
  setTimeout(() => $('#ph-need').remove(), 400);
  $('#ph-title').textContent = '2 agents working';
  phFaces.iris.set({ state: 'work' }); phSt('iris', 'npm run build', true);
  setTimeout(() => { phFaces.iris.set({ state: 'happy' }); phSt('iris', 'done · 118/118'); }, 2600);
};
$('#ph-allow').addEventListener('click', phAllow);
whenSeen($('#phone'), () => setTimeout(phAllow, 4200), 0.6);
face($<HTMLCanvasElement>('#call-face'), { shape: 'mail', color: '#c6e86b', size: 46, state: 'talk' });
$$('.wave i').forEach((b, k) => { b.style.setProperty('--k', String(k)); b.style.setProperty('--a', String(0.35 + Math.abs(Math.sin(k * 1.7)) * 0.65)); });
const CALL = ['“Book the 9:30 with Ana?”', 'You: “Yes, and move lunch.”', '“Done. Lunch is at 1.”'];
let callI = 0;
setInterval(() => { if (document.hidden) return; callI = (callI + 1) % CALL.length; $('#call-line').textContent = CALL[callI]; }, 2600);
const phone = $('#phone');
function onPhone() {
  const r = phone.getBoundingClientRect();
  const k = clamp((innerHeight - r.top) / (innerHeight + r.height));
  phone.style.setProperty('--ry', `${(0.5 - k) * 22}deg`);
}

// ════════════════ download ════════════════
let dlIntro: Intro | null = null;
whenSeen($('#download'), () => { dlIntro ??= ClipyIntro.mount($<HTMLCanvasElement>('#dl-clip'), { cx: 0.5, cy: narrow() ? 0.3 : 0.34, frac: narrow() ? 0.32 : 0.42, still: reduce }); }, 0.15);
// on a Mac, the Mac button comes first
if (/Mac/.test(navigator.platform)) $$('.cta').forEach((c) => {
  const m = c.querySelector('[data-dl="mac"]'), w = c.querySelector('[data-dl="win"]');
  if (m && w) { m.classList.add('btn-primary'); w.classList.remove('btn-primary'); m.textContent = 'Download for macOS'; w.textContent = 'Windows'; c.prepend(m); }
});

// ════════════════ loop ════════════════
placeMap();
let ticking = false;
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; onNav(); onPhone(); }); } }, { passive: true });
let rz = 0;
addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { placeMap(); onNav(); }); });
const loop = (t: number) => { if (mapOn || flows.length) drawFlows(t); if (revOn) drawRing(); requestAnimationFrame(loop); };
drawRing();
requestAnimationFrame(loop);
onNav(); onPhone();
