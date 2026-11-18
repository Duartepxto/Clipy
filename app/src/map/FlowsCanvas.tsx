// Dados a viajar pelo mapa, desenhados em canvas (espaço do ecrã) para ficarem
// nítidos a qualquer zoom. Cada envio é um enxame de partículas: saem do agente
// num leque, são puxadas para uma "cabeça" que corre pela linha reta e deixam
// rasto; uma pílula viaja por cima a dizer o que vai lá dentro. À chegada, as
// partículas entram no agente, salta um anel e um punhado de faíscas, e fica um
// "recebido" curto. Também anima as ligações dos agentes a trabalhar.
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

interface P { x: number; y: number; px: number; py: number; vx: number; vy: number; lag: number; off: number; w: number; done: boolean }
interface Spark { x: number; y: number; vx: number; vy: number; life: number }
interface Sim { parts: P[]; sparks: Spark[]; burst: Set<number>; last: number; front?: { x: number; y: number } }

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const N = 34;

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
}
const rgba = (c: [number, number, number], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const lift = (c: [number, number, number], k: number): [number, number, number] => [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k].map(Math.round) as [number, number, number];

function along(pts: { x: number; y: number }[], cum: number[], d: number) {
  const total = cum[cum.length - 1];
  const t = clamp(d, 0, total);
  let i = 1;
  while (i < cum.length - 1 && cum[i] < t) i++;
  const seg = cum[i] - cum[i - 1] || 1;
  const u = (t - cum[i - 1]) / seg;
  return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u, i };
}

function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** Pílula sólida com um ponto da cor de quem envia; `tail` desenha o bico a apontar para baixo. */
function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, c: [number, number, number], alpha: number, scale: number, tail: boolean, icon?: string) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '500 12px Geist, system-ui, sans-serif';
  const tw = ctx.measureText(text).width, lead = icon ? 16 : 14, w = tw + lead + 14, h = 26;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
  round(ctx, -w / 2, -h / 2, w, h, 13);
  ctx.fillStyle = 'rgba(16,16,19,.96)'; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = rgba(c, 0.55); ctx.lineWidth = 1; ctx.stroke();
  if (tail) {
    ctx.beginPath(); ctx.moveTo(-5, h / 2 - 0.5); ctx.lineTo(0, h / 2 + 5); ctx.lineTo(5, h / 2 - 0.5); ctx.closePath();
    ctx.fillStyle = 'rgba(16,16,19,.96)'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(-5, h / 2); ctx.lineTo(0, h / 2 + 5); ctx.lineTo(5, h / 2); ctx.strokeStyle = rgba(c, 0.55); ctx.stroke();
  }
  const lx = -w / 2 + 12;
  if (icon) {
    ctx.fillStyle = rgba(lift(c, 0.2), 1); ctx.font = '600 12px Geist, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(icon, lx + 2, 0.5);
  } else {
    ctx.fillStyle = rgba(c, 1); ctx.shadowColor = rgba(c, 0.9); ctx.shadowBlur = 6; ctx.shadowOffsetY = 0;
    ctx.beginPath(); ctx.arc(lx + 1, 0, 3, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
  }
  // sem sombra no texto: o deslocamento da sombra da pílula (6 px) com a cor do ponto
  // desenhava uma segunda cópia do texto por baixo — o "texto duplicado" nas pílulas
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
  ctx.font = '500 12px Geist, system-ui, sans-serif';
  ctx.fillStyle = '#ecebe6'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(text, -w / 2 + lead + 6, 0.5);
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
    const sims = new Map<number, Sim>();
    let raf = 0, prevMs = 0;
    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop);
      const dt = clamp((ms - (prevMs || ms)) / 16.67, 0, 3);
      prevMs = ms;
      const { flows, cam, size, pos, colorOf, hotLinks } = live.current;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(size.w * dpr) || cv.height !== Math.round(size.h * dpr)) { cv.width = Math.round(size.w * dpr); cv.height = Math.round(size.h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.w, size.h);
      const sp = (id: string) => { const p = pos(id); return p ? { x: size.w / 2 + cam.x + p.x * cam.k, y: size.h / 2 + cam.y + p.y * cam.k } : null; };
      const now = Date.now();
      const still = reduce();
      const rad = 34 * clamp(cam.k, 0.5, 1.4); // raio do agente no ecrã: as partículas nascem e entram na borda

      // ligações dos agentes a trabalhar: um risco de luz corre até ao agente
      if (!still) for (const l of hotLinks) {
        const a = sp(l.from), b = sp(l.to);
        if (!a || !b) continue;
        const c = rgb(colorOf(l.to));
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
        const tail = Math.min(46, len * 0.3);
        for (let k = 0; k < 2; k++) {
          const u = (ms / 1900 + k / 2) % 1, e = u * u * (3 - 2 * u);
          const hx = a.x + (b.x - a.x) * e, hy = a.y + (b.y - a.y) * e;
          const fade = Math.sin(u * Math.PI);
          const g = ctx.createLinearGradient(hx, hy, hx - ux * tail, hy - uy * tail);
          g.addColorStop(0, rgba(c, 0.95 * fade)); g.addColorStop(1, rgba(c, 0));
          ctx.save();
          ctx.strokeStyle = g; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.shadowColor = rgba(c, 1); ctx.shadowBlur = 8;
          ctx.beginPath(); ctx.moveTo(hx - ux * tail, hy - uy * tail); ctx.lineTo(hx, hy); ctx.stroke();
          ctx.restore();
        }
      }

      const alive = new Set<number>();
      for (const f of flows) {
        const pts = f.path.map(sp).filter((p): p is { x: number; y: number } => !!p);
        if (pts.length < 2) continue;
        const cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
        const L = cum[cum.length - 1] || 1;
        const dur = still ? 0.01 : clamp(L / 520 + 0.6, 1.0, 2.4);
        const t = (now - f.at) / 1000;
        if (t < 0 || t > dur + 2.4) continue;
        alive.add(f.id);
        const c = rgb(f.color), hi = lift(c, 0.55);
        const u = ease(clamp(t / dur, 0, 1));
        const head = along(pts, cum, u * L);
        const end = pts[pts.length - 1];

        // o enxame: cada partícula persegue um ponto um pouco atrás da cabeça
        let sim = sims.get(f.id);
        if (!sim) {
          const a0 = pts[0], b0 = pts[1], ang = Math.atan2(b0.y - a0.y, b0.x - a0.x);
          const parts: P[] = Array.from({ length: N }, () => {
            const a = ang + (Math.random() - 0.5) * 2.2, s = 2.2 + Math.random() * 3.2;
            const x = a0.x + Math.cos(ang) * rad * 0.6, y = a0.y + Math.sin(ang) * rad * 0.6;
            return { x, y, px: x, py: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, lag: 0.04 + Math.pow(Math.random(), 1.3) * 0.96, off: (Math.random() - 0.5) * 2, w: 0.8 + Math.random() * 0.6, done: false };
          });
          sim = { parts, sparks: [], burst: new Set(), last: t };
          sims.set(f.id, sim);
        }
        if (!still) {
          const dirx = (pts[Math.min(head.i, pts.length - 1)].x - pts[head.i - 1].x), diry = (pts[Math.min(head.i, pts.length - 1)].y - pts[head.i - 1].y);
          const dl = Math.hypot(dirx, diry) || 1, nx = -diry / dl, ny = dirx / dl;
          for (const p of sim.parts) {
            if (p.done) continue;
            // cada partícula segue um ponto atrás da cabeça (cauda de até 90 px, mais curta em caminhos curtos)
            const hd = t >= dur ? L : u * L;
            const tail = Math.min(90, L * 0.45) * (t >= dur ? 0 : 1 - Math.pow(u, 4));
            const tu = clamp((hd - p.lag * tail) / L, 0, 1);
            const tg = along(pts, cum, tu * L);
            // largura do enxame: mais aberto atrás, a ondular devagar; fecha-se ao chegar
            const spread = (4 + p.lag * 22) * (t >= dur ? 0.2 : 1) * (0.65 + 0.35 * Math.sin(t * 5 + p.off * 4));
            const tx = tg.x + nx * p.off * spread, ty = tg.y + ny * p.off * spread;
            p.px = p.x; p.py = p.y;
            p.vx += (tx - p.x) * 0.045 * dt; p.vy += (ty - p.y) * 0.045 * dt;
            p.vx *= Math.pow(0.86, dt); p.vy *= Math.pow(0.86, dt);
            p.x += p.vx * dt; p.y += p.vy * dt;
            if (t > dur * 0.6 && Math.hypot(end.x - p.x, end.y - p.y) < rad * 0.85) p.done = true;
          }
          // rasto e cabeça de cada partícula
          ctx.save();
          ctx.lineCap = 'round';
          for (const p of sim.parts) {
            if (p.done) continue;
            const vx = p.x - p.px, vy = p.y - p.py, v = Math.hypot(vx, vy);
            const tl = clamp(v * 3.4, 3, 30), fade = 1 - p.lag * 0.55;
            const g = ctx.createLinearGradient(p.x, p.y, p.x - (vx / (v || 1)) * tl, p.y - (vy / (v || 1)) * tl);
            g.addColorStop(0, rgba(c, 0.75 * fade)); g.addColorStop(1, rgba(c, 0));
            ctx.strokeStyle = g; ctx.lineWidth = 1.5 * p.w;
            ctx.beginPath(); ctx.moveTo(p.x - (vx / (v || 1)) * tl, p.y - (vy / (v || 1)) * tl); ctx.lineTo(p.x, p.y); ctx.stroke();
            ctx.fillStyle = rgba(hi, fade);
            const r = (1.1 + (1 - p.lag) * 0.9) * p.w;
            ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
          }
          ctx.restore();
          // a frente do enxame (as partículas que vão à frente): é aí que a pílula viaja
          let fx = 0, fy = 0, fn = 0;
          for (const p of sim.parts) if (!p.done && p.lag < 0.3) { fx += p.x; fy += p.y; fn++; }
          if (fn) sim.front = { x: fx / fn, y: fy / fn };
        }

        // envio: um anel curto na origem
        if (t < 0.5) {
          const q = t / 0.5;
          ctx.strokeStyle = rgba(c, 0.6 * (1 - q)); ctx.lineWidth = 1.6 * (1 - q) + 0.4;
          ctx.beginPath(); ctx.arc(pts[0].x, pts[0].y, rad * 0.9 + q * 30, 0, 7); ctx.stroke();
        }

        // chegada a cada agente do caminho: anel; no destino também faíscas e "recebido"
        for (let i = 1; i < pts.length; i++) {
          const arrive = still ? 0 : (cum[i] / L >= 0.999 ? dur : invEase(cum[i] / L) * dur);
          const ta = t - arrive;
          if (ta < 0 || ta > 1.2) continue;
          const last = i === pts.length - 1;
          if (!sim.burst.has(i) && !still) {
            sim.burst.add(i);
            // o agente que recebe reage (gira e acende-se)
            window.dispatchEvent(new CustomEvent('clipy:kick', { detail: f.path[i] }));
            const k = last ? 16 : 7;
            for (let s = 0; s < k; s++) {
              const a = Math.random() * 6.283, v = (last ? 2.4 : 1.6) + Math.random() * 2.6;
              sim.sparks.push({ x: pts[i].x + Math.cos(a) * rad * 0.7, y: pts[i].y + Math.sin(a) * rad * 0.7, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1 });
            }
          }
          const q = ta / 1.2;
          for (let w = 0; w < (last ? 2 : 1); w++) {
            const qw = clamp(q - w * 0.18, 0, 1);
            if (qw <= 0) continue;
            const eo = 1 - Math.pow(1 - qw, 3);
            ctx.strokeStyle = rgba(c, (last ? 0.75 : 0.45) * (1 - qw)); ctx.lineWidth = 1.8 * (1 - qw) + 0.4;
            ctx.beginPath(); ctx.arc(pts[i].x, pts[i].y, rad + eo * (last ? 46 : 30), 0, 7); ctx.stroke();
          }
          if (last) {
            const pop = clamp(ta / 0.2, 0, 1), out = clamp((ta - 0.9) / 0.3, 0, 1);
            pill(ctx, f.kind === 'reply' ? 'resposta' : 'recebido', pts[i].x, pts[i].y + rad + 34, c, pop * (1 - out), 0.85 + 0.15 * (1 - Math.pow(1 - pop, 3)), false, f.kind === 'reply' ? '✓' : '↓');
          }
        }
        // faíscas
        ctx.save();
        for (const s of sim.sparks) {
          s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= Math.pow(0.9, dt); s.vy *= Math.pow(0.9, dt); s.life -= 0.028 * dt;
          if (s.life <= 0) continue;
          ctx.fillStyle = rgba(hi, s.life);
          const r = 1.4 * s.life + 0.3;
          ctx.fillRect(s.x - r, s.y - r, r * 2, r * 2);
        }
        sim.sparks = sim.sparks.filter((s) => s.life > 0);
        ctx.restore();

        // a pílula com o que vai a ser enviado viaja por cima do enxame e assenta sobre o destino
        if (f.label) {
          const fadeIn = clamp(t / 0.22, 0, 1), fadeOut = clamp((t - (dur + 0.9)) / 0.45, 0, 1);
          const at = t <= dur ? (sim.front || head) : end;
          const lift2 = t <= dur ? 0 : clamp((t - dur) / 0.35, 0, 1) * 14;
          const y = clamp(at.y - 32 - lift2, 22, size.h - 22);
          pill(ctx, f.label, clamp(at.x, 90, size.w - 90), y, c, fadeIn * (1 - fadeOut), 0.92 + 0.08 * fadeIn, true);
        }
      }
      for (const id of sims.keys()) if (!alive.has(id)) sims.delete(id);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} className="flows" aria-hidden="true" />;
}

/** Inverso de `ease` (para saber quando a cabeça passa por um ponto do caminho). */
function invEase(y: number) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (ease(m) < y) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
