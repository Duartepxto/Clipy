/**
 * Clipy — o clipe em arame, nítido.
 *
 * As partículas voam até ao desenho do clipe e, ao chegar, viram arame: um traço
 * vetorial com sombreado de metal, um brilho especular que corre por ele e olhos
 * vetoriais que piscam e seguem o rato. Sem grão, a qualquer resolução.
 *
 *   import { createIntro, renderIntro } from './clip-wire.js';
 *   const intro = createIntro(canvas, { frac: 0.5 });   // app e site (tempo real)
 *   renderIntro(ctx, W, H, t, opts, gaze);               // trailer (determinístico)
 */

const PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const backOut = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

/** O desenho do clipe (unidades do desenho; 334.5 de altura). */
const GEOM = [
  { t: 'l', a: [-27, 190], b: [-27, 0] }, { t: 'a', c: [0, 0], r: 27, a0: PI, a1: 2 * PI }, { t: 'l', a: [27, 0], b: [27, 250] },
  { t: 'a', c: [-7.5, 250], r: 34.5, a0: 0, a1: PI }, { t: 'l', a: [-42, 250], b: [-42, 0] }, { t: 'a', c: [0, 0], r: 42, a0: PI, a1: 2 * PI }, { t: 'l', a: [42, 0], b: [42, 165] },
];
export const CLIP_H = 334.5;
const CY = 121.25, WIRE = 8.6;

/** Pontos ao longo do arame, com o comprimento acumulado (para desenhar aos bocados). */
function samplePath() {
  const pts = [];
  for (const g of GEOM) {
    const len = g.t === 'l' ? Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) : Math.abs(g.a1 - g.a0) * g.r;
    const n = Math.max(2, Math.ceil(len / 1.5));
    for (let i = pts.length ? 1 : 0; i <= n; i++) {
      const u = i / n;
      pts.push(g.t === 'l' ? [g.a[0] + (g.b[0] - g.a[0]) * u, g.a[1] + (g.b[1] - g.a[1]) * u - CY]
        : [g.c[0] + Math.cos(g.a0 + (g.a1 - g.a0) * u) * g.r, g.c[1] + Math.sin(g.a0 + (g.a1 - g.a0) * u) * g.r - CY]);
    }
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, total: cum[cum.length - 1] };
}
const PATH = samplePath();

/** Gerador pseudoaleatório com semente: o trailer sai sempre igual. */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const SCENES = new Map();
function scene(W, H, o) {
  const key = `${W}x${H}:${o.frac}:${o.cy}:${o.seed}:${o.maxH}`;
  let s = SCENES.get(key);
  if (s) return s;
  const R = rng(o.seed || 7);
  const clipH = clamp(Math.min(H * o.frac, o.maxH || 440), 90, o.maxH || 440);
  const sc = clipH / CLIP_H;
  // partículas: cada uma tem um lugar no arame e chega pela ordem do desenho
  const N = Math.round(clamp(clipH * 3.4, 380, 1500));
  const P = [];
  for (let i = 0; i < N; i++) {
    const s0 = R();
    const idx = Math.min(PATH.pts.length - 1, Math.floor(s0 * (PATH.pts.length - 1)));
    const [px, py] = PATH.pts[idx];
    const ang = R() * 2 * PI, rad = Math.max(W, H) * (0.35 + R() * 0.55);
    P.push({
      s: PATH.cum[idx] / PATH.total, tx: px + (R() - 0.5) * WIRE * 0.7, ty: py + (R() - 0.5) * WIRE * 0.7,
      sx: Math.cos(ang) * rad, sy: Math.sin(ang) * rad, curve: (R() - 0.5) * 1.6, jit: R() * 260, r: 0.7 + R() * 1.1, warm: R() < 0.22,
    });
  }
  const dust = Array.from({ length: 46 }, () => ({ a: R() * 2 * PI, sp: (0.12 + R() * 0.35) * (R() < 0.5 ? -1 : 1), rx: clipH * (0.32 + R() * 0.3), ry: clipH * (0.5 + R() * 0.25), ph: R() * 6.28, r: 0.6 + R() * 1.2 }));
  s = { sc, clipH, P, dust };
  SCENES.set(key, s);
  if (SCENES.size > 12) SCENES.delete(SCENES.keys().next().value);
  return s;
}

const FORM = { start: 250, span: 1500, eyes: 2050 };

/**
 * Desenha um fotograma. `t` em ms desde o início; `gaze` = {x,y} em -1..1 ou null.
 * Opções: frac (altura do clipe em fração de H), cy (centro vertical 0..1), seed, glow, maxH, lean (-1..1).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} W
 * @param {number} H
 * @param {number} t
 * @param {{frac?: number, cy?: number, seed?: number, glow?: number, maxH?: number, lean?: number}} [opts]
 * @param {{x: number, y: number} | null} [gaze]
 */
export function renderIntro(ctx, W, H, t, opts = {}, gaze = null) {
  const o = { frac: 0.5, cy: 0.5, seed: 7, glow: 1, ...opts };
  const S = scene(W, H, o);
  const { sc, clipH, P } = S;
  const cx = W * (o.cx ?? 0.5), cyBase = H * o.cy;
  ctx.clearRect(0, 0, W, H);

  // quanto do arame já existe (0..1) e quanto já assentou
  const drawn = easeInOut(clamp((t - FORM.start - 380) / (FORM.span + 200), 0, 1));
  const settled = clamp((t - (FORM.start + FORM.span + 300)) / 600, 0, 1);
  const bob = Math.sin(t / 1150) * 4 * settled;
  const lean = (o.lean || 0) * 0.06;
  const tilt = -0.17 + (Math.sin(t / 2100) * 0.03 + lean) * settled;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const cyC = cyBase + bob;
  const X = (lx, ly) => cx + (lx * ct - ly * st) * sc;
  const Y = (lx, ly) => cyC + (lx * st + ly * ct) * sc;

  // luz por trás: suave, nunca uma névoa
  const haloR = Math.min(clipH * 0.95, H * 0.5, W * 0.5);
  const halo = ctx.createRadialGradient(cx, cyC, 0, cx, cyC, haloR);
  halo.addColorStop(0, `rgba(255,186,110,${0.11 * o.glow * clamp(t / 1400, 0, 1)})`);
  halo.addColorStop(0.55, `rgba(255,186,110,${0.035 * o.glow})`);
  halo.addColorStop(1, 'rgba(255,186,110,0)');
  ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H);

  // ── o arame ──
  if (drawn > 0) {
    const upTo = drawn * PATH.total;
    const path = () => {
      ctx.beginPath();
      let i = 0;
      ctx.moveTo(X(...PATH.pts[0]), Y(...PATH.pts[0]));
      for (i = 1; i < PATH.pts.length && PATH.cum[i] <= upTo; i++) ctx.lineTo(X(...PATH.pts[i]), Y(...PATH.pts[i]));
      if (i < PATH.pts.length) {
        const k = (upTo - PATH.cum[i - 1]) / (PATH.cum[i] - PATH.cum[i - 1] || 1);
        const [ax, ay] = PATH.pts[i - 1], [bx, by] = PATH.pts[i];
        ctx.lineTo(X(ax + (bx - ax) * k, ay + (by - ay) * k), Y(ax + (bx - ax) * k, ay + (by - ay) * k));
      }
    };
    const w = WIRE * sc;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // sombra projetada
    ctx.save(); ctx.translate(w * 0.5, w * 0.9); path(); ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = w * 1.05; ctx.filter = `blur(${Math.max(1, w * 0.6)}px)`; ctx.stroke(); ctx.restore();
    ctx.filter = 'none';
    // corpo de metal: sombreado de cilindro iluminado de cima à esquerda
    const g = ctx.createLinearGradient(cx - 46 * sc, cyC - 40 * sc, cx + 46 * sc, cyC + 40 * sc);
    g.addColorStop(0, '#f4f6fb'); g.addColorStop(0.35, '#c9cfdb'); g.addColorStop(0.62, '#8c95a8'); g.addColorStop(1, '#5d6476');
    // aresta escura por fora, para recortar no fundo
    path(); ctx.strokeStyle = 'rgba(14,16,22,0.55)'; ctx.lineWidth = w * 1.16; ctx.stroke();
    path(); ctx.strokeStyle = g; ctx.lineWidth = w; ctx.stroke();
    // brilho no topo do arame
    ctx.save(); ctx.translate(-w * 0.18, -w * 0.2); path(); ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = Math.max(0.8, w * 0.22); ctx.stroke(); ctx.restore();
    // luz que corre pelo arame: na formação segue a ponta; depois passa de 3,4 em 3,4 s
    const run = settled < 1 ? drawn : ((t - FORM.start - FORM.span) % 3400) / 3400;
    const head = run * PATH.total, len = PATH.total * 0.09;
    if (settled < 1 || (t - FORM.start - FORM.span) % 3400 < 3400 * 0.9) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      path(); ctx.setLineDash([len * sc, PATH.total * 4 * sc]); ctx.lineDashOffset = -(head - len) * sc;
      ctx.strokeStyle = 'rgba(255,236,205,0.9)'; ctx.lineWidth = w * 0.55; ctx.shadowColor = 'rgba(255,190,110,0.9)'; ctx.shadowBlur = w * 2.2; ctx.stroke();
      ctx.restore();
    }
  }

  // ── partículas: voam até ao arame e desaparecem nele ──
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of P) {
    const arrive = FORM.start + p.s * FORM.span + p.jit;
    const k = clamp((t - (arrive - 1100)) / 1100, 0, 1);
    if (k <= 0 && t > arrive) continue;
    const e = easeOut(k);
    const fade = t > arrive ? clamp(1 - (t - arrive) / 260, 0, 1) : clamp((t - FORM.start + 600 - p.s * 300) / 700, 0, 1);
    if (fade <= 0.01) continue;
    const bend = p.curve * Math.sin(e * PI) * 0.4;
    const lx = p.sx / sc + (p.tx - p.sx / sc) * e, ly = p.sy / sc + (p.ty - p.sy / sc) * e;
    const dx = p.tx - p.sx / sc, dy = p.ty - p.sy / sc;
    const x = X(lx - dy * bend * 0.15, ly + dx * bend * 0.15), y = Y(lx - dy * bend * 0.15, ly + dx * bend * 0.15);
    ctx.fillStyle = p.warm ? `rgba(255,200,140,${0.85 * fade})` : `rgba(236,240,250,${0.9 * fade})`;
    ctx.beginPath(); ctx.arc(x, y, p.r * (0.8 + 0.6 * (1 - e)), 0, 2 * PI); ctx.fill();
  }
  // poeira fina à volta, depois de formado
  const dIn = clamp((t - 1900) / 1200, 0, 1);
  if (dIn > 0) for (const d of S.dust) {
    const a = d.a + (t / 1000) * d.sp;
    const lx = Math.cos(a) * d.rx / sc, ly = Math.sin(a) * d.ry / sc * 0.9;
    const tw = 0.4 + 0.6 * Math.pow(Math.sin(t / 420 + d.ph) * 0.5 + 0.5, 3);
    ctx.fillStyle = `rgba(240,232,215,${0.5 * tw * dIn})`;
    ctx.beginPath(); ctx.arc(X(lx, ly), Y(lx, ly), d.r, 0, 2 * PI); ctx.fill();
  }
  ctx.restore();

  // ── olhos vetoriais ──
  const eIn = clamp((t - FORM.eyes) / 420, 0, 1);
  if (eIn > 0) {
    const pop = backOut(eIn);
    const cyc = (t / 1000) % 4.2;
    const blink = cyc > 3.95 ? Math.abs(Math.cos((cyc - 3.95) * 12.5)) : 1;
    let gx = Math.sin(t / 1600) * 0.6, gy = 0.15 + Math.sin(t / 2100) * 0.2;
    if (gaze) { gx = clamp(gaze.x, -1, 1); gy = clamp(gaze.y, -1, 1); }
    for (const ex of [-9.6, 9.6]) {
      const ecx = X(ex, 36 - CY), ecy = Y(ex, 36 - CY);
      const rx = 7.6 * sc * pop, ry = 10.4 * sc * pop * (0.12 + 0.88 * blink);
      ctx.save(); ctx.translate(ecx, ecy); ctx.rotate(tilt);
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 4 * sc; ctx.shadowOffsetY = 1.2 * sc;
      ctx.fillStyle = '#fbf8f1'; ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, 2 * PI); ctx.fill();
      ctx.shadowColor = 'transparent';
      if (blink > 0.35) {
        ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, 2 * PI); ctx.clip();
        const px = gx * 3.1 * sc, py = (gy * 3.6 + 1.2) * sc;
        ctx.fillStyle = '#14120e'; ctx.beginPath(); ctx.ellipse(px, py, 4.3 * sc * pop, 4.6 * sc * pop * blink, 0, 0, 2 * PI); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(px + 1.5 * sc, py - 1.7 * sc, 1.25 * sc, 0, 2 * PI); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }
  return t > FORM.eyes + 400;
}

/**
 * Monta a introdução num <canvas> com o tamanho do elemento (tempo real, segue o rato).
 * @param {HTMLCanvasElement} canvas
 * @param {{frac?: number, cx?: number, cy?: number, still?: boolean, interactive?: boolean, maxH?: number, seed?: number, onFormed?: () => void}} [opts]
 */
export function createIntro(canvas, opts = {}) {
  const o = { frac: 0.5, cy: 0.5, still: false, interactive: true, ...opts };
  const ctx = canvas.getContext('2d');
  let raf = 0, dead = false, seen = true, fired = false, W = 0, H = 0;
  const mouse = { x: 0, y: 0, on: false };
  const t0 = performance.now();
  const fit = () => {
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  fit();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
  ro?.observe(canvas);
  const onMove = (e) => { const r = canvas.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.on = true; };
  if (o.interactive) window.addEventListener('pointermove', onMove);
  // fora do ecrã não desenha; quando volta, continua onde o tempo vai
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; if (seen && !raf && !dead) raf = requestAnimationFrame(frame); }) : null;
  io?.observe(canvas);
  const frame = (now) => {
    raf = 0;
    if (dead || !seen) return;
    raf = requestAnimationFrame(frame);
    const t = o.still ? 9000 : now - t0;
    const clipH = clamp(Math.min(H * o.frac, o.maxH || 440), 90, o.maxH || 440);
    const gaze = mouse.on ? { x: (mouse.x - W * (o.cx ?? 0.5)) / (clipH * 0.9), y: (mouse.y - H * o.cy) / (clipH * 0.9) } : null;
    const lean = mouse.on ? clamp((mouse.x - W * (o.cx ?? 0.5)) / (W / 2), -1, 1) : 0;
    const ready = renderIntro(ctx, W, H, t, { ...o, lean }, gaze);
    if (ready && !fired) { fired = true; o.onFormed?.(); }
  };
  raf = requestAnimationFrame(frame);
  return { set(next) { Object.assign(o, next); }, destroy() { dead = true; io?.disconnect(); cancelAnimationFrame(raf); ro?.disconnect(); window.removeEventListener('pointermove', onMove); } };
}
