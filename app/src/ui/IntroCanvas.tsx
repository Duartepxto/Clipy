// Animação de início: partículas espalhadas pelo ecrã juntam-se para formar o
// clipe. Depois nunca fica parado: luz a correr pelo arame, ondas de choque,
// poeira em órbita, o clipe a balançar; os olhos acordam, piscam e seguem o
// rato, e as partículas fogem do cursor e voltam.
import { useEffect, useRef } from 'react';

type Seg = { t: 'l'; a: [number, number]; b: [number, number] } | { t: 'a'; c: [number, number]; r: number; a0: number; a1: number };
const PI = Math.PI;
const GEOM: Seg[] = [
  { t: 'l', a: [-27, 190], b: [-27, 0] }, { t: 'a', c: [0, 0], r: 27, a0: PI, a1: 2 * PI }, { t: 'l', a: [27, 0], b: [27, 250] },
  { t: 'a', c: [-7.5, 250], r: 34.5, a0: 0, a1: PI }, { t: 'l', a: [-42, 250], b: [-42, 0] }, { t: 'a', c: [0, 0], r: 42, a0: PI, a1: 2 * PI }, { t: 'l', a: [42, 0], b: [42, 165] },
];
const WIRE = 8, CLIP_H = 334.5, CY = 121.25;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const segLen = (g: Seg) => (g.t === 'l' ? Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) : Math.abs(g.a1 - g.a0) * g.r);

interface Props { mode?: 'full' | 'boot'; onFormed?: () => void; still?: boolean }

export function IntroCanvas({ mode = 'full', onFormed, still = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(onFormed);
  done.current = onFormed;

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0, dead = false;
    const mouse = { x: -999, y: -999, on: false };
    const onMove = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.on = true; };
    window.addEventListener('pointermove', onMove);

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const full = mode === 'full';
    const clipH = clamp(Math.min(H * (full ? 0.58 : 0.54), 420), 170, 420);
    const sc = clipH / CLIP_H;
    const cx = W / 2, cyC = H * 0.5;
    const tilt0 = (-10 * PI) / 180;

    // ── partículas do clipe (coordenadas locais, centradas no clipe) ──
    const px0: number[] = [], py0: number[] = [], sx: number[] = [], sy: number[] = [];
    const dl: number[] = [], bright: number[] = [], curve: number[] = [], size: number[] = [], along: number[] = [];
    const wireR = (WIRE / 2) * sc;
    const grain = Math.max(1.5, 1.9 * sc);
    const total = GEOM.reduce((a, g) => a + segLen(g), 0);
    let cum = 0;
    for (const g of GEOM) {
      const len = segLen(g);
      const n = Math.ceil(len / 1.7);
      for (let i = 0; i < n; i++) {
        const u = i / n;
        const [x, y] = g.t === 'l' ? [g.a[0] + (g.b[0] - g.a[0]) * u, g.a[1] + (g.b[1] - g.a[1]) * u] : [g.c[0] + Math.cos(g.a0 + (g.a1 - g.a0) * u) * g.r, g.c[1] + Math.sin(g.a0 + (g.a1 - g.a0) * u) * g.r];
        for (let k = 0; k < 3; k++) {
          const a = Math.random() * 2 * PI, r = wireR * Math.sqrt(Math.random());
          const ox = Math.cos(a) * r, oy = Math.sin(a) * r;
          const lit = (ox * -0.6 + oy * -0.7) / (wireR || 1);
          px0.push(x * sc + ox); py0.push((y - CY) * sc + oy);
          sx.push(Math.random() * W); sy.push(Math.random() * H);
          dl.push(Math.random() * 650); curve.push((Math.random() - 0.5) * 2); size.push(grain * (0.8 + Math.random() * 0.5));
          bright.push(clamp(0.58 + 0.42 * lit + (Math.random() - 0.5) * 0.25, 0, 1));
          along.push((cum + len * u) / total);
        }
      }
      cum += len;
    }
    const N = px0.length;

    // ── poeira em órbita ──
    const dust = Array.from({ length: full ? 120 : 80 }, () => ({
      a: Math.random() * 2 * PI, sp: (0.18 + Math.random() * 0.55) * (Math.random() < 0.5 ? -1 : 1),
      rx: clipH * (0.2 + Math.random() * 0.4), ry: clipH * (0.4 + Math.random() * 0.42), ph: Math.random() * 6.28,
      s: 0.9 + Math.random() * 1.8, al: 0.25 + Math.random() * 0.6, warm: Math.random() < 0.3,
    }));

    // ── olhos ──
    const eyeCells: { gx: number; gy: number; ex: number }[] = [];
    const estep = 1.7;
    for (const ex of [-9.5, 9.5]) for (let gy = -12; gy <= 12; gy += estep) for (let gx = -9; gx <= 9; gx += estep) if ((gx / 8.4) ** 2 + (gy / 11.4) ** 2 <= 1) eyeCells.push({ gx, gy, ex });

    const T0 = performance.now();
    const FORM_END = 2600;
    let fired = false;
    const frame = (nowMs: number) => {
      if (dead) return;
      raf = requestAnimationFrame(frame);
      const t = still ? 9000 : nowMs - T0;
      ctx.clearRect(0, 0, W, H);

      // o clipe respira: sobe e desce, inclina e ondula
      const formed = clamp((t - 2300) / 600, 0, 1);
      const bob = Math.sin(t / 1100) * 5 * formed;
      const tilt = tilt0 + Math.sin(t / 1900) * 0.035 * formed;
      const ct = Math.cos(tilt), st = Math.sin(tilt);
      const ccy = cyC + bob;
      const place = (lx: number, ly: number): [number, number] => [cx + lx * ct - ly * st, ccy + lx * st + ly * ct];

      // brilho ambiente que pulsa
      const glow = 0.1 + 0.05 * Math.sin(t / 700);
      const g = ctx.createRadialGradient(cx, ccy, 0, cx, ccy, clipH * 0.85);
      g.addColorStop(0, `rgba(255,176,77,${glow * clamp(t / 1800, 0, 1)})`); g.addColorStop(1, 'rgba(255,176,77,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

      // poeira: orbita o clipe e cintila
      const dustIn = clamp((t - 900) / 1200, 0, 1);
      for (const d of dust) {
        const a = d.a + (t / 1000) * d.sp;
        const [x, y] = place(Math.cos(a) * d.rx, Math.sin(a) * d.ry * 0.9);
        const front = Math.sin(a) > -0.2;
        const tw = 0.55 + 0.45 * Math.sin(t / 300 + d.ph);
        const al = d.al * tw * dustIn * (front ? 1 : 0.45);
        ctx.fillStyle = d.warm ? `rgba(255,190,110,${al})` : `rgba(235,238,245,${al})`;
        const s = d.s * (front ? 1 : 0.75);
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }

      // onda de choque: de 4 em 4 segundos um anel de energia atravessa o clipe
      const pulseT = (((t - 3000) % 4200) + 4200) % 4200;
      const pulseR = t > 3000 ? (pulseT / 4200) * clipH * 0.95 : -999;
      if (pulseR > 0) {
        ctx.strokeStyle = `rgba(255,190,110,${0.28 * (1 - pulseT / 4200)})`; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(cx, ccy, pulseR, 0, 7); ctx.stroke();
      }

      const mouseOn = mouse.on && t > 2400;
      for (let i = 0; i < N; i++) {
        const [tx, ty] = place(px0[i], py0[i]);
        const p = clamp((t - 450 - dl[i]) / 1700, 0, 1);
        const e = easeOut(p);
        const dx = tx - sx[i], dy = ty - sy[i];
        const bend = curve[i] * Math.sin(e * PI) * 0.35;
        let x = sx[i] + dx * e - dy * bend, y = sy[i] + dy * e + dx * bend;
        let b = bright[i];
        if (p < 1) { x += Math.sin(t / 900 + i) * 6 * (1 - e); y += Math.cos(t / 1100 + i * 1.7) * 6 * (1 - e); }
        else {
          // formado: ondula, a luz corre pelo arame e a onda de choque empurra
          x += Math.sin(t / 650 + py0[i] * 0.045) * 1.5 * sc * 2 + Math.sin(t / 310 + i * 0.37) * 0.3;
          y += Math.cos(t / 800 + i * 0.53) * 0.3;
          b = clamp(b + Math.pow(Math.max(0, Math.sin(t / 380 - along[i] * 16)), 10) * 0.6, 0, 1);
          if (pulseR > 0) {
            const rd = Math.hypot(x - cx, y - ccy), off = Math.abs(rd - pulseR);
            if (off < 28) { const f = (1 - off / 28) * 7; x += ((x - cx) / (rd || 1)) * f; y += ((y - ccy) / (rd || 1)) * f; b = clamp(b + (1 - off / 28) * 0.5, 0, 1); }
          }
          if (mouseOn) {
            const mx = x - mouse.x, my = y - mouse.y, d2 = mx * mx + my * my;
            if (d2 < 90 * 90) { const d = Math.sqrt(d2) || 1, f = (1 - d / 90) * 26; x += (mx / d) * f; y += (my / d) * f; }
          }
        }
        const a = 0.25 + 0.75 * e;
        ctx.fillStyle = `rgba(${Math.round(mix(92, 255, b))},${Math.round(mix(95, 253, b))},${Math.round(mix(101, 248, b))},${a})`;
        const s = size[i] * (0.7 + 0.3 * e) * (1 + 0.25 * Math.sin(t / 240 + i));
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }

      // olhos: aparecem depois de formado, piscam e seguem o rato
      const eyeT = clamp((t - 2000) / 400, 0, 1);
      if (eyeT > 0) {
        const bl = (t / 1000) % 3.6 > 3.45 ? Math.abs(Math.cos((((t / 1000) % 3.6) - 3.45) * 22)) : 1;
        let gxv = Math.sin(t / 1300) * 0.8, gyv = 0.25 + Math.sin(t / 1700) * 0.25;
        if (mouse.on) { gxv = clamp((mouse.x - cx) / 280, -1, 1); gyv = clamp((mouse.y - ccy) / 280, -1, 1); }
        const sq = 0.15 + 0.85 * bl;
        ctx.globalAlpha = eyeT;
        for (const c of eyeCells) {
          const pdx = c.gx - (2.2 + gxv * 3.2), pdy = c.gy - (2 + gyv * 3.6);
          const sh = Math.hypot(c.gx - (3.6 + gxv * 3.2), c.gy - (0.4 + gyv * 3.6));
          ctx.fillStyle = sh < 1.6 ? '#ffffff' : Math.hypot(pdx, pdy) < 4.4 ? '#15130f' : '#fbf8f1';
          const [x, y] = place((c.ex + c.gx) * sc, (36 - CY + c.gy * sq) * sc);
          const s = estep * sc * 1.15 * (0.6 + 0.4 * eyeT);
          ctx.fillRect(x - s / 2, y - s / 2, s, s);
        }
        ctx.globalAlpha = 1;
      }

      if (!fired && t > FORM_END) { fired = true; done.current?.(); }
    };
    raf = requestAnimationFrame(frame);
    return () => { dead = true; cancelAnimationFrame(raf); window.removeEventListener('pointermove', onMove); };
  }, [mode, still]);

  return <canvas ref={ref} className="intro-canvas" aria-hidden="true" />;
}
