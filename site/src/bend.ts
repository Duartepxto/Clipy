// The opening: a straight wire comes in, bends three times and is Clipy. Real bending: every point
// follows from the angle before it, and each bend is a spring, so the clip gives a little when touched.
import { calm } from './shell';

const ARC = [84.8, 108.4, 131.9], LEN = [190, ARC[0], 250, ARC[1], 250, ARC[2], 165], DS = 5;
const MID = LEN[0] + LEN[1] + LEN[2] + ARC[1] / 2, TOTAL = LEN.reduce((a, b) => a + b);
const START = [LEN[0], LEN[0] + LEN[1] + LEN[2], LEN[0] + LEN[1] + LEN[2] + LEN[3] + LEN[4]];
/** How far the wire has turned at length s, with bend j done b[j] of the way. */
const turn = (s: number, b: number[]) => { let a = 0; for (let j = 0; j < 3; j++) a += Math.PI * b[j] * Math.max(0, Math.min(1, (s - START[j]) / ARC[j])); return a; };

export function mountBend(root: HTMLElement, cv: HTMLCanvasElement) {
  const g = cv.getContext('2d')!, b = calm ? [1, 1, 1] : [0, 0, 0], v = [0, 0, 0], from = [0.45, 0.85, 0.65];
  let W = 0, H = 0, k = 1, ax = 0, ay = 0, raf = 0, last = 0, t = calm ? 9 : -0.25, seen = true, lean = 0, mx = 0, my = 0, gx = 0, gy = 0, nextHop = 7;
  const n0 = Math.round(MID / DS), n1 = Math.round((TOTAL - MID) / DS), pts = new Float32Array((n0 + n1 + 1) * 2);
  const size = () => {
    const d = Math.min(1.75, devicePixelRatio || 1), wide = innerWidth > 860;
    W = root.clientWidth; H = root.clientHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); g.lineCap = g.lineJoin = 'round';
    const tall = wide ? Math.min(H * 0.78, W * 0.62, 760) : Math.min(H * 0.4, 380);
    k = tall / 335; ax = wide ? W - Math.max(W * 0.05, (W - 1180) / 2) - 90 * k : W / 2; ay = wide ? H * 0.5 + tall * 0.47 : H - 96;
  };
  const path = (ox = 0, oy = 0) => { g.beginPath(); g.moveTo(pts[0] + ox, pts[1] + oy); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i] + ox, pts[i + 1] + oy); };
  const draw = () => {
    const mid = turn(MID, b), base = Math.PI + lean, w = 8 * k, slide = t < 0.45 && !calm ? Math.pow(1 - Math.max(0, t + 0.25) / 0.7, 3) * W * 1.3 : 0;
    let x = ax + slide, y = ay;
    pts[n0 * 2] = x; pts[n0 * 2 + 1] = y;
    for (let i = 1; i <= n1; i++) { const a = base + turn(MID + (i - 0.5) * DS, b) - mid; x += Math.cos(a) * DS * k; y += Math.sin(a) * DS * k; pts[(n0 + i) * 2] = x; pts[(n0 + i) * 2 + 1] = y; }
    x = ax + slide; y = ay;
    for (let i = 1; i <= n0; i++) { const a = base + turn(MID - (i - 0.5) * DS, b) - mid; x -= Math.cos(a) * DS * k; y -= Math.sin(a) * DS * k; pts[(n0 - i) * 2] = x; pts[(n0 - i) * 2 + 1] = y; }
    g.clearRect(0, 0, W, H);
    g.globalAlpha = 0.35; g.strokeStyle = '#000'; g.lineWidth = w * 1.15; path(w * 0.7, w * 1.1); g.stroke(); g.globalAlpha = 1;
    for (const [q, c, o] of [[1, '#4c4f53', 0], [0.86, '#85888c', 0.03], [0.62, '#bfc2c5', 0.09], [0.36, '#e6e8ea', 0.15], [0.14, '#fff', 0.21]] as const) { g.lineWidth = w * q; g.strokeStyle = c; path(-w * o, -w * o); g.stroke(); }
    // a light that runs along the wire once it is done
    const run = (t - 2.6) % 9;
    if (!calm && run > 0 && run < 1.5) { g.save(); g.setLineDash([60 * k, TOTAL * k * 2]); g.lineDashOffset = -run / 1.5 * TOTAL * k; g.lineWidth = w * 0.5; g.strokeStyle = '#ffdca8'; path(-w * 0.1, -w * 0.1); g.stroke(); g.restore(); }
    // eyes sit under the inner bend and go where it goes
    const open = calm ? 1 : Math.max(0, Math.min(1, (t - 1.75) / 0.22));
    if (open) {
      const i = Math.round((START[0] + ARC[0] / 2) / DS) * 2, A = base + turn(START[0] + ARC[0] / 2, b) - mid - Math.PI * 2 * Math.round((base - mid) / (Math.PI * 2));
      const cyc = (t + 0.4) % 5.2, lid = cyc < 0.14 ? Math.abs(cyc / 0.07 - 1) : 1, ex = pts[i], ey = pts[i + 1];
      g.save(); g.translate(ex, ey); g.rotate(A); g.scale(k, k);
      const d = Math.hypot(gx, gy) || 1, far = Math.min(1, d / 200), px = (gx / d) * 3.9 * far, py = (gy / d) * 5 * far;
      for (const s of [-1, 1]) {
        g.fillStyle = '#fffaf0'; g.beginPath(); g.ellipse(s * 11.5, 58, 9.6, Math.max(0.6, 12 * open * lid), 0, 0, 7); g.fill();
        if (open * lid > 0.5) { g.fillStyle = '#14110e'; g.beginPath(); g.arc(s * 11.5 + px, 58 + py, 5.3, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(s * 11.5 + px + 1.7, 56.2 + py, 1.5, 0, 7); g.fill(); }
      }
      g.restore();
    }
  };
  const frame = (now: number) => {
    raf = 0;
    const dt = Math.min(0.032, (now - last) / 1000 || 0.016); last = now; t += dt;
    for (let s = 0; s < 2; s++) for (let j = 0; j < 3; j++) { const goal = t > from[j] ? 1 + Math.sin(t * 1.3 + j) * 0.006 : 0; v[j] += ((goal - b[j]) * 62 - v[j] * 8.4) * dt / 2; b[j] += v[j] * dt / 2; }
    if (t > nextHop) { nextHop = t + 6 + Math.random() * 4; v[0] -= 0.9; v[2] -= 0.7; }
    const look = mx || my, tx = look ? mx - ax : Math.sin(t * 0.5) * 160, ty = look ? my - (ay - 226 * k) : Math.cos(t * 0.37) * 60;
    gx += (tx - gx) * 0.12; gy += (ty - gy) * 0.12;
    lean += ((t > 1.6 ? Math.max(-1, Math.min(1, gx / 700)) * 0.06 + 0.045 + Math.sin(t * 0.8) * 0.008 : 0) - lean) * 0.05;
    draw();
    if (seen && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const wake = () => { if (!raf && !calm && seen && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  size(); draw();
  new ResizeObserver(() => { size(); draw(); }).observe(root);
  if (calm) return;
  const near = (e: PointerEvent | MouseEvent) => { const r = root.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; return Math.abs(mx - ax) < 60 * k && my < ay + 20 && my > ay - 340 * k; };
  root.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') near(e); }, { passive: true });
  root.addEventListener('pointerleave', () => { mx = my = 0; });
  root.addEventListener('click', (e) => { if (near(e) && t > 2) { v[0] -= 4.5; v[1] -= 1.6; v[2] -= 4; } });
  new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; wake(); }).observe(root);
  document.addEventListener('visibilitychange', wake);
}
