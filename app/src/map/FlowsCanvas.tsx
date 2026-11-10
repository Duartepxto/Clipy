// Dados a viajar pelo mapa. Desenhado em canvas (espaço do ecrã) para ficar
// nítido a qualquer zoom: um pacote de partículas com rasto, uma etiqueta
// que diz o que vai lá dentro, ondas em cada agente que o recebe e um
// "recebido" no destino. Também anima as ligações dos agentes a trabalhar.
import { useEffect, useRef } from 'react';
import type { Flow } from '../store.ts';

interface Cam { x: number; y: number; k: number }
export interface FlowsProps {
  flows: Flow[];
  cam: Cam;
  size: { w: number; h: number };
  pos: (id: string) => { x: number; y: number } | null;
  colorOf: (id: string) => string;
  hotLinks: { from: string; to: string }[];
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function hexA(hex: string, a: number) {
  const h = hex.replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return `rgba(${parseInt(n.slice(0, 2), 16)},${parseInt(n.slice(2, 4), 16)},${parseInt(n.slice(4, 6), 16)},${a})`;
}

function along(pts: { x: number; y: number }[], cum: number[], d: number) {
  const total = cum[cum.length - 1];
  const t = clamp(d, 0, total);
  let i = 1;
  while (i < cum.length - 1 && cum[i] < t) i++;
  const seg = cum[i] - cum[i - 1] || 1;
  const u = (t - cum[i - 1]) / seg;
  return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u };
}

function chip(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, alpha: number, scale = 1) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '600 11.5px Geist, system-ui, sans-serif';
  const w = ctx.measureText(text).width + 22, h = 24;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const r = 12;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + r, -h / 2); ctx.arcTo(w / 2, -h / 2, w / 2, h / 2, r); ctx.arcTo(w / 2, h / 2, -w / 2, h / 2, r);
  ctx.arcTo(-w / 2, h / 2, -w / 2, -h / 2, r); ctx.arcTo(-w / 2, -h / 2, w / 2, -h / 2, r); ctx.closePath();
  ctx.fillStyle = 'rgba(14,13,11,.92)'; ctx.fill();
  ctx.strokeStyle = hexA(color, 0.85); ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#f2ede3'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0.5);
  ctx.restore();
}

export function FlowsCanvas(props: FlowsProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  live.current = props;
  const reduce = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0;
    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop);
      const { flows, cam, size, pos, colorOf, hotLinks } = live.current;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(size.w * dpr) || cv.height !== Math.round(size.h * dpr)) { cv.width = Math.round(size.w * dpr); cv.height = Math.round(size.h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.w, size.h);
      const sp = (id: string) => { const p = pos(id); return p ? { x: size.w / 2 + cam.x + p.x * cam.k, y: size.h / 2 + cam.y + p.y * cam.k } : null; };
      const now = Date.now();
      const still = reduce();

      // ligações dos agentes a trabalhar: um risco de luz corre até ao agente
      if (!still) for (const l of hotLinks) {
        const a = sp(l.from), b = sp(l.to);
        if (!a || !b) continue;
        const c = colorOf(l.to);
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
        const tail = Math.min(46, len * 0.3);
        for (let k = 0; k < 2; k++) {
          const u = (ms / 1900 + k / 2) % 1, e = u * u * (3 - 2 * u);
          const hx = a.x + (b.x - a.x) * e, hy = a.y + (b.y - a.y) * e;
          const fade = Math.sin(u * Math.PI);
          const g = ctx.createLinearGradient(hx, hy, hx - ux * tail, hy - uy * tail);
          g.addColorStop(0, hexA(c, 0.95 * fade)); g.addColorStop(1, hexA(c, 0));
          ctx.save();
          ctx.strokeStyle = g; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.shadowColor = c; ctx.shadowBlur = 8;
          ctx.beginPath(); ctx.moveTo(hx - ux * tail, hy - uy * tail); ctx.lineTo(hx, hy); ctx.stroke();
          ctx.restore();
        }
      }

      for (const f of flows) {
        const pts = f.path.map(sp).filter((p): p is { x: number; y: number } => !!p);
        if (pts.length < 2) continue;
        const cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
        const L = cum[cum.length - 1] || 1;
        const dur = still ? 0.01 : clamp(L / 480 + 0.55, 1.0, 2.6);
        const t = (now - f.at) / 1000;
        if (t < 0 || t > dur + 2.2) continue;
        const u = ease(clamp(t / dur, 0, 1));
        const head = along(pts, cum, u * L);
        const col = f.color;

        // envio: onda curta na origem
        if (t < 0.45) {
          const q = t / 0.45;
          ctx.strokeStyle = hexA(col, 0.7 * (1 - q)); ctx.lineWidth = 2 * (1 - q) + 0.5;
          ctx.beginPath(); ctx.arc(pts[0].x, pts[0].y, 18 + q * 34, 0, 7); ctx.stroke();
        }

        // cauda contínua + cabeça
        if (t <= dur + 0.05) {
          const N = 14;
          let prev = along(pts, cum, Math.max(0, u - 0.1) * L);
          for (let i = 1; i <= N; i++) {
            const du = Math.max(0, u - 0.1 * (1 - i / N));
            const p = along(pts, cum, du * L);
            const q = i / N;
            ctx.strokeStyle = hexA(col, 0.75 * q * q); ctx.lineWidth = 0.6 + 3.2 * q; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(p.x, p.y); ctx.stroke();
            prev = p;
          }
          ctx.save();
          ctx.shadowColor = col; ctx.shadowBlur = 18;
          ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(head.x, head.y, 4.4, 0, 7); ctx.fill();
          ctx.fillStyle = col; ctx.beginPath(); ctx.arc(head.x, head.y, 3, 0, 7); ctx.fill();
          ctx.restore();
        }

        // receção em cada agente do caminho (ondas) e no destino ("recebido")
        for (let i = 1; i < pts.length; i++) {
          const arrive = still ? 0 : (cum[i] / L) * 0.97 * dur;
          const ta = t - arrive;
          if (ta < 0 || ta > 1.1) continue;
          const q = ta / 1.1, last = i === pts.length - 1;
          for (let w = 0; w < (last ? 3 : 2); w++) {
            const qw = clamp(q - w * 0.16, 0, 1);
            if (qw <= 0) continue;
            ctx.strokeStyle = hexA(col, (last ? 0.85 : 0.55) * (1 - qw)); ctx.lineWidth = 2.4 * (1 - qw) + 0.4;
            ctx.beginPath(); ctx.arc(pts[i].x, pts[i].y, 22 + qw * (last ? 70 : 52), 0, 7); ctx.stroke();
          }
          if (last) {
            const pop = clamp(ta / 0.18, 0, 1), out = clamp((ta - 0.8) / 0.3, 0, 1);
            const s = 0.6 + 0.4 * (1 - Math.pow(1 - pop, 3)) + 0.12 * Math.sin(clamp(ta / 0.35, 0, 1) * Math.PI);
            chip(ctx, f.kind === 'reply' ? '✓ resposta' : f.kind === 'handoff' ? '↓ recebido' : '↓ recebido', pts[i].x, pts[i].y + 64, col, pop * (1 - out), s);
          }
        }

        // a etiqueta com o que vai a ser enviado, junto ao pacote
        if (f.label) {
          const fadeIn = clamp(t / 0.18, 0, 1), fadeOut = clamp((t - (dur + 0.8)) / 0.5, 0, 1);
          const at = t <= dur ? head : pts[pts.length - 1];
          const y = clamp(at.y - 30 - (t <= dur ? 0 : 26), 18, size.h - 18);
          chip(ctx, f.label, clamp(at.x, 70, size.w - 70), y, col, fadeIn * (1 - fadeOut));
        }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} className="flows" aria-hidden="true" />;
}
