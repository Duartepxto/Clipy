// Fundo animado de cada tema, desenhado em canvas por trás do mapa.
// Leve de propósito (poucas dezenas de partículas), pára quando a janela
// está escondida e fica estático com "reduzir movimento".
import { useEffect, useRef } from 'react';
import type { ThemeId } from '../../../shared/types.ts';

interface P { x: number; y: number; r: number; a: number; s: number; ph: number }

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const make = (n: number, f: () => Partial<P>): P[] => Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), r: 1, a: 1, s: 1, ph: Math.random() * 6.283, ...f() }));

export function Sky({ theme, still }: { theme: ThemeId; still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    let W = 0, H = 0, raf = 0, shoot: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
    let nextShoot = performance.now() + rnd(4000, 9000);
    const fit = () => {
      const d = Math.min(1.5, window.devicePixelRatio || 1);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.max(1, Math.round(W * d)); cv.height = Math.max(1, Math.round(H * d));
      ctx.setTransform(d, 0, 0, d, 0, 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(cv);

    const stars = make(theme === 'noite' ? 150 : theme === 'aurora' ? 70 : theme === 'por-do-sol' ? 40 : 0, () => ({ r: rnd(0.4, 1.5), a: rnd(0.3, 1), s: rnd(0.4, 1.6) }));
    const rising = make(theme === 'brasa' ? 34 : theme === 'por-do-sol' ? 30 : theme === 'oceano' ? 36 : 0, () => ({ r: rnd(1, theme === 'oceano' ? 5 : 2.2), a: rnd(0.15, 0.6), s: rnd(0.012, 0.05) }));
    const COLOR: Partial<Record<ThemeId, string>> = { brasa: '255,176,77', 'por-do-sol': '255,160,100', oceano: '170,225,255' };

    const frame = (ms: number) => {
      const t = ms / 1000;
      ctx.clearRect(0, 0, W, H);
      // estrelas
      for (const s of stars) {
        const tw = still ? 1 : 0.55 + 0.45 * Math.sin(t * s.s + s.ph);
        ctx.fillStyle = theme === 'por-do-sol' ? `rgba(255,230,220,${s.a * tw * 0.5})` : `rgba(220,230,255,${s.a * tw})`;
        ctx.beginPath(); ctx.arc(s.x * W, s.y * H * (theme === 'noite' ? 1 : 0.6), s.r, 0, 7); ctx.fill();
      }
      // estrela cadente (noite)
      if (theme === 'noite' && !still) {
        if (!shoot && ms > nextShoot) { shoot = { x: rnd(0.2, 0.9) * W, y: rnd(0, 0.35) * H, vx: -rnd(5, 8), vy: rnd(2.5, 4), life: 1 }; nextShoot = ms + rnd(6000, 14000); }
        if (shoot) {
          const g = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x - shoot.vx * 14, shoot.y - shoot.vy * 14);
          g.addColorStop(0, `rgba(255,255,255,${shoot.life})`); g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.strokeStyle = g; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(shoot.x, shoot.y); ctx.lineTo(shoot.x - shoot.vx * 14, shoot.y - shoot.vy * 14); ctx.stroke();
          shoot.x += shoot.vx; shoot.y += shoot.vy; shoot.life -= 0.018;
          if (shoot.life <= 0) shoot = null;
        }
      }
      // aurora: fitas que ondulam
      if (theme === 'aurora') {
        const cols = ['41,242,166', '106,92,255', '14,200,200'];
        cols.forEach((c, i) => {
          const base = H * (0.16 + i * 0.07);
          const g = ctx.createLinearGradient(0, base - 90, 0, base + 150);
          g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(0.35, `rgba(${c},${0.16 - i * 0.03})`); g.addColorStop(1, `rgba(${c},0)`);
          ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, H);
          for (let x = 0; x <= W; x += 16) ctx.lineTo(x, base + Math.sin(x * 0.006 + (still ? 0 : t * (0.25 + i * 0.1)) + i * 2) * 46 + Math.sin(x * 0.015 - (still ? 0 : t * 0.4)) * 14);
          ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
        });
      }
      // pôr do sol: sol a pulsar no horizonte
      if (theme === 'por-do-sol') {
        const pulse = still ? 1 : 1 + 0.04 * Math.sin(t * 0.6);
        const g = ctx.createRadialGradient(W / 2, H * 1.02, 0, W / 2, H * 1.02, H * 0.62 * pulse);
        g.addColorStop(0, 'rgba(255,200,120,.55)'); g.addColorStop(0.25, 'rgba(255,110,70,.28)'); g.addColorStop(0.6, 'rgba(180,60,120,.12)'); g.addColorStop(1, 'rgba(120,40,160,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
      // partículas que sobem (brasas, faíscas, bolhas)
      const col = COLOR[theme];
      if (col) for (const p of rising) {
        if (!still) { p.y -= p.s * 0.012 * (theme === 'oceano' ? 1.4 : 1); p.x += Math.sin(t * 0.6 + p.ph) * 0.0004; if (p.y < -0.05) { p.y = 1.05; p.x = Math.random(); } }
        const fade = Math.min(1, p.y * 3, (1 - p.y) * 3 + 0.2);
        if (theme === 'oceano') { ctx.strokeStyle = `rgba(${col},${p.a * 0.7 * fade})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x * W, p.y * H, p.r, 0, 7); ctx.stroke(); }
        else { ctx.fillStyle = `rgba(${col},${p.a * fade})`; ctx.fillRect(p.x * W, p.y * H, p.r, p.r); }
      }
      if (!still) raf = requestAnimationFrame(frame);
    };
    frame(performance.now()); // desenha já e agenda o ciclo (um só: o frame volta a pedir-se a si próprio)
    const vis = () => { cancelAnimationFrame(raf); if (!document.hidden && !still) raf = requestAnimationFrame(frame); };
    document.addEventListener('visibilitychange', vis);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis); };
  }, [theme, still]);
  return <canvas ref={ref} className="sky" aria-hidden="true" />;
}
