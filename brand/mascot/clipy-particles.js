/**
 * Clipy — personagens em partículas.
 *
 * Motor sem dependências (canvas 2D), extraído do protótipo Solar Demo
 * (Agent.dc.html) e usado na app, no site e no trailer.
 *
 *   import { mountAgent } from './clipy-particles.js';
 *   const a = mountAgent(canvas, { shape: 'clip', state: 'idle', size: 160 });
 *   a.set({ state: 'work' });   // muda estado
 *   a.destroy();
 *
 * Formas:  clip · laptop · braces · lens · globe · book · doc · mail · you
 * Estados: idle · work · talk · ask · sleep · happy · stalled
 */

export const SHAPES = ['clip', 'laptop', 'braces', 'lens', 'globe', 'book', 'doc', 'mail', 'you'];
export const STATES = ['idle', 'work', 'talk', 'ask', 'sleep', 'happy', 'stalled'];

const PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fr = (v) => v - Math.floor(v);
const SHAPE_CACHE = {};

function build(name) {
  const P = [];
  const add = (x, y, z, nx, ny, nz, g) => P.push([x, y, z, nx, ny, nz, g]);
  const arc = (cx, cy, r, a0, a1, n = 24) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = a0 + ((a1 - a0) * i) / n;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    });
  const chaikin = (p, it = 3) => {
    for (let k = 0; k < it; k++) {
      const q = [p[0]];
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[i], b = p[i + 1];
        q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      q.push(p[p.length - 1]);
      p = q;
    }
    return p;
  };
  const resample = (path, ds) => {
    const out = [];
    let carry = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      if (!L) continue;
      let s = carry;
      while (s < L) { out.push([a[0] + (dx * s) / L, a[1] + (dy * s) / L, dx / L, dy / L]); s += ds; }
      carry = s - L;
    }
    return out;
  };
  const tube = (path, r, g, ds = 0.028, m = 8, z0 = 0) =>
    resample(path, ds).forEach(([x, y, tx, ty], j) => {
      for (let k = 0; k < m; k++) {
        const a = (k / m) * 6.2832 + j * 2.39996, c = Math.cos(a), s = Math.sin(a);
        const nx = -ty * c, ny = tx * c, nz = s;
        add(x + nx * r, y + ny * r, z0 + nz * r, nx, ny, nz, g);
      }
    });
  const inPoly = (x, y, poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const slab = (poly, d, g, h = 0.045, z0 = 0) => {
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    let row = 0;
    for (let y = Math.min(...ys) + h / 2; y < Math.max(...ys); y += h * 0.866, row++)
      for (let x = Math.min(...xs) + (row % 2 ? h / 2 : 0) + h / 4; x < Math.max(...xs); x += h)
        if (inPoly(x, y, poly)) { add(x, y, z0 + d, 0, 0, 1, g); add(x, y, z0 - d, 0, 0, -1, g); }
    let ar = 0;
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; ar += a[0] * b[1] - b[0] * a[1]; }
    const sg = ar > 0 ? -1 : 1;
    resample([...poly, poly[0]], h * 0.8).forEach(([x, y, tx, ty]) => {
      const nx = ty * sg, ny = -tx * sg;
      for (let k = -1; k <= 1; k += d > 0.03 ? 0.5 : 2) add(x, y, z0 + k * d, nx, ny, 0, g);
    });
  };
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const sphere = (n, r, cx, cy, g) => {
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, rr = Math.sqrt(1 - y * y), th = i * 2.39996;
      const x = Math.cos(th) * rr, z = Math.sin(th) * rr;
      add(cx + x * r, cy + y * r, z * r, x, y, z, g);
    }
  };

  let face = { x: 0, y: 0, z: 0.1, s: 0.62 }, fd = false;
  if (name === 'clip') {
    // a mesma geometria do logótipo (clipe Gem real, brand/scripts/build_logo.py)
    const k = 1 / 150, cy = 121.25;
    const cp = [
      [-27, 190], [-27, 0], ...arc(0, 0, 27, PI, 2 * PI, 20),
      [27, 250], ...arc(-7.5, 250, 34.5, 0, PI, 24),
      [-42, 0], ...arc(0, 0, 42, PI, 2 * PI, 28), [42, 165],
    ].map(([x, y]) => [x * k * 1.15, (y - cy) * k]);
    tube(cp, 0.034, 0, 0.018, 8);
    face = { x: 0, y: (32 - cy) * k, z: 0.06, s: 0.36 };
  } else if (name === 'laptop') {
    const b0 = P.length; slab(rect(-0.72, -0.66, 0.72, 0.2), 0.035, 1, 0.042);
    for (let i = b0; i < P.length; i++) P[i][2] += (P[i][1] - 0.2) * 0.2;
    const b1 = P.length; slab(rect(-0.86, 0, 0.86, 0.5), 0.018, 0, 0.05);
    for (let i = b1; i < P.length; i++) { const [x, y, z, nx, ny, nz] = P[i]; P[i] = [x, 0.24 - z, 0.06 + y, nx, -nz, ny, 0]; }
    face = { x: 0, y: -0.24, z: 0.02, s: 0.6 }; fd = true;
  } else if (name === 'braces') {
    const L = chaikin([[-0.36, -0.74], [-0.6, -0.66], [-0.56, -0.14], [-0.82, 0], [-0.56, 0.14], [-0.6, 0.66], [-0.36, 0.74]]);
    tube(L, 0.066, 2, 0.024); tube(L.map(([x, y]) => [-x, y]), 0.066, 3, 0.024);
    face = { x: 0, y: -0.04, z: 0.05, s: 0.6 };
  } else if (name === 'lens') {
    tube(arc(-0.12, -0.14, 0.5, 0, 2 * PI, 64), 0.078, 0, 0.024); tube([[0.26, 0.25], [0.72, 0.7]], 0.11, 0, 0.024, 10);
    slab(arc(-0.12, -0.14, 0.42, 0, 2 * PI, 30), 0.004, 4, 0.085);
    face = { x: -0.12, y: -0.14, z: 0.03, s: 0.6 };
  } else if (name === 'globe') {
    sphere(1300, 0.8, 0, 0, 5);
    face = { x: 0, y: -0.02, z: 0.8, s: 0.8 }; fd = true;
  } else if (name === 'book') {
    slab([[-0.86, -0.48], [-0.03, -0.56], [-0.03, 0.52], [-0.86, 0.5]], 0.02, 6, 0.045);
    slab([[0.03, -0.56], [0.86, -0.48], [0.86, 0.5], [0.03, 0.52]], 0.02, 7, 0.045);
    tube([[0, -0.58], [0, 0.55]], 0.03, 0, 0.03, 6);
    face = { x: 0, y: -0.08, z: 0.26, s: 0.78 }; fd = true;
  } else if (name === 'doc') {
    slab([[-0.55, -0.76], [0.24, -0.76], [0.55, -0.45], [0.55, 0.76], [-0.55, 0.76]], 0.035, 0, 0.042);
    slab([[0.24, -0.76], [0.24, -0.45], [0.55, -0.45]], 0.015, 8, 0.04, 0.05);
    P.forEach((p) => {
      if (p[5] > 0.5 && p[1] > 0.2) {
        const ri = Math.round((p[1] - 0.28) / 0.15);
        if (ri >= 0 && ri <= 2 && Math.abs(p[1] - (0.28 + ri * 0.15)) < 0.03 && p[0] > -0.42 && p[0] < 0.42 - ri * 0.14) p[6] = 10;
      }
    });
    face = { x: 0, y: -0.24, z: 0.04, s: 0.6 }; fd = true;
  } else if (name === 'mail') {
    slab(rect(-0.56, -0.84, 0.56, -0.56), 0.012, 11, 0.05, -0.01); slab(rect(-0.84, -0.54, 0.84, 0.54), 0.05, 0, 0.045);
    tube([[-0.8, -0.5], [0, 0.08], [0.8, -0.5]], 0.04, 9, 0.025, 6, 0.07);
    face = { x: 0, y: 0.25, z: 0.06, s: 0.46 }; fd = true;
  } else {
    sphere(700, 0.34, 0, -0.36, 0);
    tube([[0, 0.32], [0, -0.06]], 0.13, 0, 0.03, 10);
    slab(rect(-0.66, 0.32, 0.66, 0.66), 0.2, 0, 0.048);
    P.forEach((q) => { if (q[1] > 0.6) q[6] = 9; });
    face = { x: 0, y: -0.36, z: 0.34, s: 0.46 }; fd = true;
  }
  const N = P.length, o = { N, d: new Float32Array(N * 7), h: new Float32Array(N), face, fd };
  P.forEach((p, i) => { o.d.set(p, i * 7); o.h[i] = fr(Math.sin(i * 12.9898) * 43758.5); });
  return o;
}

const rgb = (h) => {
  h = String(h || '');
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map((c) => c + c).join('');
  if (!/^#[0-9a-f]{6}/i.test(h)) h = '#f1e7d0';
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const nv = (v) => { const m = Math.hypot(...v); return v.map((a) => a / m); };
const LIGHT = nv([-0.5, -0.6, 0.62]);
const HALF = nv([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);
const MODE = { you: 'orbit', laptop: 'rise', braces: 'rise', lens: 'orbit', globe: 'orbit', book: 'rise', doc: 'rise', mail: 'drift', clip: 'orbit' };

/**
 * A cara: olhos e boca em traço limpo, projetados no plano da cara (acompanham a rotação).
 * `at(x, y)` devolve o ponto no ecrã; `u` é o tamanho de uma unidade da cara em píxeis.
 */
function drawFace(ctx, F, at, u, turn, roll, eyeC, mouthC) {
  const { st, t } = F, eyeY = F.ecy;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1.2, 0.085 * u);
  const path = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => { const q = at(x, y); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke(); };
  const arc = (cx, cy, w, h) => path(Array.from({ length: 13 }, (_, i) => { const k = i / 6 - 1; return [cx + k * w, cy + h * (1 - k * k)]; }));
  for (const s of [-1, 1]) {
    const ex = s * F.ecx;
    ctx.fillStyle = ctx.strokeStyle = eyeC;
    if (st === 'stalled') { path([[ex - 0.1, eyeY - 0.1], [ex + 0.1, eyeY + 0.1]]); path([[ex + 0.1, eyeY - 0.1], [ex - 0.1, eyeY + 0.1]]); }
    else if (st === 'sleep') arc(ex, eyeY, 0.13, 0.07);
    else if (st === 'happy') arc(ex, eyeY + 0.06, 0.14, -0.16);
    else {
      const [x, y] = at(ex + F.lx, eyeY);
      ctx.beginPath(); ctx.ellipse(x, y, F.rx * u * turn, Math.max(0.8, F.ry * u), roll, 0, 7); ctx.fill();
      // olhos com pupila (o clipe): a pupila segue o olhar
      if (F.pupil && F.ry > 0.1) { const [px, py] = at(ex + F.lx + F.gx, eyeY + F.gy); ctx.fillStyle = '#15130f'; ctx.beginPath(); ctx.ellipse(px, py, F.rx * 0.6 * u * turn, F.rx * 0.72 * u, roll, 0, 7); ctx.fill(); }
    }
  }
  ctx.strokeStyle = ctx.fillStyle = mouthC;
  const mx = F.lx * 0.6;
  if (st === 'ask') path(Array.from({ length: 9 }, (_, i) => { const x = -0.14 + i * 0.035; return [x, 0.4 + 0.025 * Math.sin(x * 30 + t * 12)]; }));
  else if (st === 'happy') arc(mx, 0.3, 0.24, 0.16);
  else if (st === 'talk') { const [x, y] = at(mx, 0.38); ctx.beginPath(); ctx.ellipse(x, y, 0.13 * u * turn, Math.max(0.8, F.mo * u), roll, 0, 7); ctx.fill(); }
  else if (st === 'stalled') arc(mx, 0.44, 0.17, -0.1);
  else if (st === 'work' || st === 'sleep') arc(mx, 0.38, 0.11, 0.02);
  else arc(mx, 0.33, 0.16, 0.09);
}

/**
 * Desenha um frame. Função pura sobre o estado `self` — usada pelo loop
 * e também diretamente pelo trailer (render determinístico por tempo).
 */
export function drawAgent(self, ctx, W, props, t, now) {
  const p = props, sz = p.size || 64, st = p.state || 'idle', shape = p.shape || 'clip';
  const seed = p.seed || (sz % 7) + 1, chief = !!p.chief;
  const o = SHAPE_CACHE[shape] || (SHAPE_CACHE[shape] = build(shape)), N = o.N, d = o.d, FC = o.face;
  if (!self.X || self.X.length < N) {
    self.X = new Float32Array(N); self.Y = new Float32Array(N); self.S = new Float32Array(N);
    self.B = new Int8Array(N); self.Lr = new Int8Array(N);
  }
  const { X, Y, S, B, Lr } = self;
  const frac = sz <= 36 ? 0.34 : sz <= 72 ? 0.62 : 1;
  const asm = p.assemble ? clamp((now - self.t0 - 150) / 1900, 0, 1) : 1;
  ctx.clearRect(0, 0, W, W);
  // recebeu alguma coisa: uma volta completa a abrandar, um clarão e um pequeno salto (0..1, decai em ~0,9 s)
  const kk = clamp(p.kickK || 0, 0, 1);
  const cx0 = W / 2, R = W * (chief ? 0.27 : 0.3) * (1 + 0.07 * Math.sin(kk * Math.PI));
  const ask = st === 'ask', work = st === 'work', slp = st === 'sleep', bad = st === 'stalled', hap = st === 'happy', talk = st === 'talk';
  let C = rgb(p.color || '#f1e7d0');
  if (ask) { const k = 0.3 + 0.22 * Math.sin(t * 5); C = C.map((v, j) => v + ([255, 160, 40][j] - v) * k); }
  if (bad) C = C.map((v, j) => v + ([255, 93, 108][j] - v) * 0.7);
  if (kk > 0) C = C.map((v) => v + (255 - v) * 0.45 * kk);
  C = C.map((v) => Math.round(v));
  const bob = hap ? -Math.abs(Math.sin(t * 7)) * R * 0.1 : ask ? Math.sin(t * 4 + seed) * R * 0.04 : slp ? Math.sin(t + seed) * R * 0.03 : talk ? Math.sin(t * 9) * R * 0.015 : Math.sin(t * 1.5 + seed) * R * 0.03;
  const cy0 = W * (chief ? 0.54 : 0.5) + bob;
  // o rato: a cabeça e os olhos viram-se para o cursor (suavizado em mountAgent)
  const am = p.aim && !slp && !bad ? p.aim : null, ax = am ? am.x : 0, ay = am ? am.y : 0;
  const yaw = (am ? 0.12 : 0.3) * Math.sin(t * 0.7 + seed) + (work ? 0.3 * Math.sin(t * 1.7) * (am ? 0.5 : 1) : 0) + (hap ? 0.22 * Math.sin(t * 9) : 0) + (bad ? 0.04 * Math.sin(t * 30) : 0) + (p.yaw || 0) + ax * 0.62 + (kk > 0 ? Math.PI * 2 * (1 - Math.pow(kk, 2.2)) : 0);
  const pit = 0.2 + 0.06 * Math.sin(t * 0.9 + seed) + (slp ? 0.12 : 0) + (p.pitch || 0) - ay * 0.34;
  const roll = slp ? 0.2 + 0.03 * Math.sin(t) : ask ? 0.06 * Math.sin(t * 5) : talk ? 0.04 * Math.sin(t * 3) : 0.03 * Math.sin(t * 0.6 + seed);
  const cr = Math.cos(roll), sr = Math.sin(roll), cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
  const rot = (x, y, z) => {
    const x1 = x * cr - y * sr, y1 = x * sr + y * cr, x2 = x1 * cyw + z * syw, z2 = -x1 * syw + z * cyw;
    return [x2, y1 * cp - z2 * sp, y1 * sp + z2 * cp];
  };
  const bl = st === 'idle' || talk || work ? ((t + seed) % 4.3 > 4.15 ? Math.abs(Math.cos((((t + seed) % 4.3) - 4.15) * 21)) : 1) : 1;
  const F = {
    st, t,
    ry: (ask ? 0.26 : work ? 0.12 : 0.22) * Math.max(bl, 0.04),
    rx: ask ? 0.145 : 0.13,
    lx: (st === 'idle' ? 0.025 * Math.sin(t * 0.5 + seed) + (p.look || 0) : p.look || 0) + ax * 0.11,
    ecx: 0.33, ecy: -0.09 + (ask ? -0.08 : work ? 0.05 : 0),
    mo: talk ? 0.03 + 0.07 * Math.abs(Math.sin(t * 11)) * Math.abs(Math.sin(t * 3.7 + 1)) : 0,
    pupil: shape === 'clip',
    gx: shape === 'clip' ? 0.05 * clamp(p.gaze ? p.gaze.x : am ? ax : 0.6 + 0.4 * Math.sin(t * 0.4 + seed), -1, 1) : 0,
    gy: shape === 'clip' ? 0.06 * clamp(p.gaze ? p.gaze.y : am ? ay : 0.25, -1, 1) : 0,
  };
  if (F.pupil) { F.ry *= 1.25; F.rx *= 1.12; F.ecx = 0.3; }
  const dot = Math.max(1.1, R * 0.02 * (sz > 100 ? 1.2 : 1) + (sz <= 48 ? 0.5 : 0)), face = asm > 0.88;
  const br = work ? 0.06 + 0.06 * Math.sin(t * 6) : talk ? 0.03 * Math.abs(Math.sin(t * 8)) : 0.015 * Math.sin(t * 1.2);
  const flip = work ? Math.pow(Math.sin(t * 1.6) * 0.5 + 0.5, 2) * (PI - 0.84) : 0, wig = work ? 1 : hap ? 0.6 : 0;
  const scan = fr(t * 0.55) * 1.0 - 0.7, glint = 2.2 * Math.sin(t * (work ? 2.4 : 0.7)), spinG = t * (work ? 1.2 : 0.25), wr = -0.45 + fr(t * 0.5) * 0.95;

  // poeira à volta
  // parado, quase nenhuma: as partículas soltas são sinal de atividade, não enfeite
  const busy = work || talk || ask || hap || kk > 0, D = sz <= 40 ? 0 : busy ? (sz > 72 ? 60 : 24) : (sz > 72 ? 10 : 0), dust = [];
  const MC = ask ? [255, 176, 77] : bad ? [255, 93, 108] : C.map((v) => (v + (255 - v) * 0.35) | 0), mode = work ? MODE[shape] : 'orbit';
  for (let k = 0; k < D; k++) {
    const h1 = o.h[(k * 3) % N], h2 = o.h[(k * 7 + 50) % N], h3 = o.h[(k * 11 + 100) % N];
    const spd = (work ? 1.5 : ask ? 0.8 : slp ? 0.1 : hap ? 2 : bad ? 0.05 : talk ? 0.7 : 0.3) * (0.55 + h2 * 0.9);
    let dx, dy, front;
    if (mode === 'rise') { const u = fr(h2 + t * spd * 0.14); dx = (h1 - 0.5) * R * 2.2 + Math.sin(t * 2 + k) * R * 0.05; dy = R * (1 - u * 2.1); front = k % 2 === 0; }
    else if (mode === 'drift') { const u = fr(h1 + t * spd * 0.12); dx = R * (-1.3 + u * 2.6); dy = (h2 - 0.5) * R * 1.4 + Math.sin(u * 9 + k) * R * 0.05; front = k % 2 === 0; }
    else {
      const a = h1 * 6.283 + t * spd * (k % 2 ? 1 : -1);
      const rr = R * (1 + h3 * 0.6 + (hap ? 0.3 * Math.abs(Math.sin(t * 3 + h1 * 4)) : 0) + (ask ? 0.12 * Math.sin(t * 5 + h1 * 6) : 0));
      dx = Math.cos(a) * rr; dy = Math.sin(a) * rr * 0.28 + (h2 - 0.5) * R * 1.5;
      if (slp) dy = (((h2 + t * 0.05) % 1) - 0.5) * R * 1.6;
      front = Math.sin(a) > 0;
    }
    if (bad) dx += Math.sin(t * 30 + k) * R * 0.02;
    const al = (0.18 + 0.5 * h3) * (front ? 1 : 0.4) * asm * (1 - Math.min(1, Math.abs(dy) / (R * 1.15)) * 0.5);
    dust.push([cx0 + dx, cy0 + dy, dot * (0.6 + 0.7 * h2) * (front ? 1.05 : 0.75), Math.max(0, al), front]);
  }
  const drawDust = (f2) => {
    for (const q of dust) if (q[4] === f2) { ctx.fillStyle = `rgba(${MC.join(',')},${q[3].toFixed(3)})`; ctx.fillRect(q[0] - q[2] / 2, q[1] - q[2] / 2, q[2], q[2]); }
  };
  drawDust(false);

  // corpo: contorno nítido parado, mais solto quando trabalha
  const FZ = busy ? 0.84 : 0.95;
  for (let i = 0; i < N; i++) {
    if (o.h[i] > frac) { Lr[i] = -1; continue; }
    const k = i * 7;
    let x = d[k], y = d[k + 1], z = d[k + 2], nx = d[k + 3], ny = d[k + 4], nz = d[k + 5];
    const g = d[k + 6], lx = x, ly = y;
    if (g === 6 || g === 7) {
      const th = g === 6 ? 0.42 : -0.42 - flip, c = Math.cos(th), s = Math.sin(th);
      const x1 = x * c + z * s; z = -x * s + z * c; x = x1;
      const n1 = nx * c + nz * s; nz = -nx * s + nz * c; nx = n1;
    } else if (g === 2) x -= br; else if (g === 3) x += br;
    else if (g === 11) y -= work ? 0.14 * (Math.sin(t * 2.4) * 0.5 + 0.5) : 0.03 * Math.sin(t * 1.3);
    if (wig && shape === 'clip') x += 0.045 * wig * Math.sin(y * 5 + t * 7);
    const [X3, Y3, Z3] = rot(x, y, z), [NX, NY, NZ] = rot(nx, ny, nz);
    const lit = Math.max(0, NX * LIGHT[0] + NY * LIGHT[1] + NZ * LIGHT[2]);
    const spec = Math.pow(Math.max(0, NX * HALF[0] + NY * HALF[1] + NZ * HALF[2]), 22), rim = Math.pow(1 - Math.abs(NZ), 3);
    let b = 0.1 + 0.55 * lit + 0.6 * spec + 0.3 * rim * (ask ? 1.4 : 1);
    if (g === 4) b = b * 0.3 + 0.3 * Math.exp(-Math.pow(lx + ly - glint, 2) * 8);
    else if (g === 5) {
      const lon = Math.atan2(lx, d[k + 2]) + spinG, lat = Math.asin(clamp(ly / 0.8, -1, 1));
      if (Math.abs(Math.sin(lon * 3)) < 0.13 || Math.abs(Math.sin(lat * 4)) < 0.1) b += 0.35; else b *= 0.75;
    } else if (g === 1 && nz > 0.5 && work) b += 0.5 * Math.exp(-Math.pow(ly - scan, 2) * 120);
    else if (g === 10) b += work ? (lx < wr ? 0.6 : 0.05) : 0.4;
    else if (g === 9) b += 0.3; else if (g === 11) b += 0.25; else if (g === 8) b += 0.15;
    if (o.fd && face && d[k + 5] > 0.5) { const u = (lx - FC.x) / FC.s, v = (ly - FC.y) / FC.s; if ((u * u) / 0.72 + (v * v) / 0.55 < 1) b *= 0.28; }
    if (slp) b *= 0.7;
    let PX = cx0 + X3 * R, PY = cy0 + Y3 * R;
    const fzz = o.h[(i + 11) % N];
    if (fzz > FZ) {
      const a = (fzz - FZ) / (1 - FZ), w = (0.75 + 0.25 * Math.sin(t * (work ? 4 : 1.4) + i)) * R * (0.07 + 0.1 * a);
      PX += (o.h[(i + 13) % N] - 0.5) * 2 * w + NX * w; PY += (o.h[(i + 17) % N] - 0.5) * 2 * w + NY * w; b *= 0.55 + 0.3 * (1 - a);
    }
    if (asm < 1) {
      const e0 = clamp(asm * 1.5 - o.h[(i + 7) % N] * 0.5, 0, 1), e = 1 - Math.pow(1 - e0, 3);
      const sx = cx0 + (o.h[(i + 3) % N] - 0.5) * W * 1.3, sy = cy0 + (o.h[(i + 5) % N] - 0.5) * W * 1.3;
      PX = sx + (PX - sx) * e; PY = sy + (PY - sy) * e; b *= 0.3 + 0.7 * e;
    }
    X[i] = PX; Y[i] = PY; S[i] = dot * (0.8 + 0.25 * (Z3 + 1)) * (fzz > FZ ? 0.7 : 1);
    B[i] = clamp(Math.floor(b * 5.99), 0, 5); Lr[i] = Z3 < -0.15 ? 0 : Z3 < 0.15 ? 1 : 2;
  }
  for (let ly = 0; ly < 3; ly++) for (let bi = 0; bi < 6; bi++) {
    const dd = bi / 5;
    ctx.fillStyle = `rgb(${C.map((v) => clamp(v * (0.2 + 0.8 * dd) + (255 - v) * Math.max(0, dd - 0.72) * 2.2, 0, 255) | 0).join(',')})`;
    ctx.globalAlpha = (ly === 0 ? 0.6 : 1) * (asm < 1 ? 0.4 + 0.6 * asm : 1);
    ctx.beginPath();
    let any = false;
    for (let i = 0; i < N; i++) if (Lr[i] === ly && B[i] === bi) { ctx.rect(X[i] - S[i] / 2, Y[i] - S[i] / 2, S[i], S[i]); any = true; }
    if (any) ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawDust(true);

  // cara
  if (face) {
    const eyeC = p.eye || '#fff8ea', mouthC = p.eye || `rgb(${C.map((v) => (v + (255 - v) * 0.6) | 0).join(',')})`;
    ctx.globalAlpha = clamp((asm - 0.88) / 0.12, 0, 1);
    const front = Math.cos(yaw);
    if (front > 0.1) drawFace(ctx, F, (fx, fy) => { const q = rot(FC.x + fx * FC.s, FC.y + fy * FC.s, FC.z + 0.02); return [cx0 + q[0] * R, cy0 + q[1] * R]; }, FC.s * R, front, roll, eyeC, mouthC);
    ctx.globalAlpha = 1;
  }
  // coroa do Chief
  if (chief && asm > 0.9) {
    const kx = cx0, ky = cy0 - R * 1.14 - bob * 0.3, kw = R * 0.22;
    ctx.strokeStyle = `rgb(${C.map((v) => (v + (255 - v) * 0.6) | 0).join(',')})`;
    ctx.lineWidth = Math.max(1.3, R * 0.032); ctx.lineJoin = 'round'; ctx.beginPath();
    ctx.moveTo(kx - kw, ky + kw * 0.5); ctx.lineTo(kx - kw, ky - kw * 0.15); ctx.lineTo(kx - kw * 0.45, ky + kw * 0.15);
    ctx.lineTo(kx, ky - kw * 0.35); ctx.lineTo(kx + kw * 0.45, ky + kw * 0.15); ctx.lineTo(kx + kw, ky - kw * 0.15);
    ctx.lineTo(kx + kw, ky + kw * 0.5); ctx.closePath(); ctx.stroke();
  }
  // anéis de "precisa de ti"
  if (ask) for (let k = 0; k < 2; k++) {
    const ph = (t * 0.9 + k * 0.5) % 1;
    ctx.strokeStyle = `rgba(255,170,50,${0.45 * (1 - ph)})`; ctx.lineWidth = 1.5; ctx.beginPath();
    ctx.ellipse(cx0, cy0, R * (1.2 + ph * 0.6), R * (1.2 + ph * 0.6), 0, 0, 7); ctx.stroke();
  }
  if (slp && sz > 40) {
    const u = (t * 0.35 + seed * 0.1) % 1;
    ctx.globalAlpha = 0.7 * (1 - u); ctx.fillStyle = `rgb(${C.join(',')})`;
    ctx.font = `600 ${(R * 0.3) | 0}px "Instrument Sans", sans-serif`; ctx.fillText('z', cx0 + R * (0.75 + u * 0.4), cy0 - R * (0.8 + u * 0.7));
    ctx.font = `600 ${(R * 0.2) | 0}px "Instrument Sans", sans-serif`; ctx.fillText('z', cx0 + R * (1 + u * 0.3), cy0 - R * (1.15 + u * 0.5));
    ctx.globalAlpha = 1;
  }
  if (hap && sz > 40) for (let k = 0; k < 6; k++) {
    const u = (t * 0.8 + k / 6) % 1, a = k * 1.047 + t * 0.3;
    ctx.globalAlpha = (1 - u) * 0.9; ctx.fillStyle = '#fff8ea';
    const sx2 = cx0 + Math.cos(a) * R * (1.05 + u * 0.7), sy2 = cy0 + Math.sin(a) * R * (1.05 + u * 0.7) - u * R * 0.3, ss = dot * (1.7 - u);
    ctx.fillRect(sx2 - ss / 2, sy2 - ss / 2, ss, ss);
    ctx.globalAlpha = 1;
  }
}

// posição do rato, partilhada por todos os agentes (um só ouvinte)
const MOUSE = { x: 0, y: 0, on: false, last: 0, n: 0 };
function trackMouse() {
  if (MOUSE.n++ > 0 || typeof window === 'undefined') return;
  window.addEventListener('pointermove', (e) => { MOUSE.x = e.clientX; MOUSE.y = e.clientY; MOUSE.on = true; MOUSE.last = performance.now(); }, { passive: true });
  document.addEventListener('pointerleave', () => { MOUSE.on = false; });
}

/** Monta um agente animado num <canvas>. */
export function mountAgent(canvas, initial = {}) {
  let props = { shape: 'clip', state: 'idle', size: 110, ...initial };
  trackMouse();
  const aim = { x: 0, y: 0 };
  const self = { t0: performance.now() };
  // vale o pedido do sistema e o das definições do Clipy, e pode mudar com a app aberta
  const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let visible = true, raf = 0, drawn = 0;
  const size = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(props.size * dpr);
    canvas.style.width = canvas.style.height = props.size + 'px';
  };
  size();
  // O ciclo só corre enquanto o agente está à vista e a janela visível; parado, não gasta nada.
  const shown = () => visible && !document.hidden;
  const wake = () => { if (!raf && shown()) raf = requestAnimationFrame(frame); };
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; wake(); }) : null;
  io && io.observe(canvas);
  document.addEventListener('visibilitychange', wake);
  const frame = (ms) => {
    raf = 0;
    if (!shown()) return;
    // `fps` (opcional): personagens pequenos ou ao fundo não precisam de 60 imagens por segundo
    if (props.fps && ms - drawn < 1000 / props.fps - 4) { raf = requestAnimationFrame(frame); return; }
    drawn = ms;
    const reduce = !!calm?.matches || document.documentElement.dataset.motion === 'reduce';
    {
      // alvo: direção do cursor em relação ao centro do agente; sem rato há 6 s volta a olhar em frente
      let tx = 0, ty = 0;
      if (MOUSE.on && !reduce && !props.aimOff && ms - MOUSE.last < 6000) {
        const r = canvas.getBoundingClientRect(), reach = Math.max(260, r.width * 3);
        tx = clamp((MOUSE.x - (r.left + r.width / 2)) / reach, -1, 1);
        ty = clamp((MOUSE.y - (r.top + r.height / 2)) / reach, -1, 1);
      }
      aim.x += (tx - aim.x) * 0.12; aim.y += (ty - aim.y) * 0.12;
      const live = Math.abs(aim.x) + Math.abs(aim.y) > 0.004;
      const kickK = props.kick && !reduce ? clamp(1 - (ms - props.kick) / 900, 0, 1) : 0;
      drawAgent(self, canvas.getContext('2d'), canvas.width, live || kickK ? { ...props, aim: live ? aim : null, kickK } : props, props.paused || reduce ? 1.7 : ms / 1000, ms);
    }
    raf = requestAnimationFrame(frame);
  };
  wake();
  return {
    set(next) {
      const resized = next.size && next.size !== props.size;
      if (next.assemble) self.t0 = performance.now();
      props = { ...props, ...next };
      if (resized) size();
      wake();
    },
    get props() { return props; },
    destroy() { cancelAnimationFrame(raf); raf = -1; io && io.disconnect(); document.removeEventListener('visibilitychange', wake); },
  };
}
