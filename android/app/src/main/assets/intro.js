/*
 * Clipy — a intro: o clipe é feito de partículas.
 *
 * Milhares de pontos formam um volume à volta do arame do clipe, em 3D. Começam
 * espalhados numa nuvem larga e juntam-se devagar, a rodar; o clipe fica a respirar
 * e a girar um pouco em perspetiva, com a profundidade a dar-lhe corpo. Os olhos
 * aparecem no fim e seguem a inclinação do telemóvel (ou o dedo). Contenção: uma
 * luz suave atrás, nada de flashes nem raios. Tocar manda uma onda pelas partículas.
 *
 *   const intro = ClipyIntro.mount(canvas, { frac, cy, onDone });  intro.stop();
 */
(function () {
  const PI = Math.PI, TAU = PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const expo = (t) => { t = clamp(t, 0, 1); return t === 1 ? 1 : 1 - Math.pow(2, -10 * t); };

  // o desenho do clipe (o mesmo dos ícones), 334.5 de altura, centrado
  const GEOM = [
    { t: 'l', a: [-27, 190], b: [-27, 0] }, { t: 'a', c: [0, 0], r: 27, a0: PI, a1: TAU }, { t: 'l', a: [27, 0], b: [27, 250] },
    { t: 'a', c: [-7.5, 250], r: 34.5, a0: 0, a1: PI }, { t: 'l', a: [-42, 250], b: [-42, 0] }, { t: 'a', c: [0, 0], r: 42, a0: PI, a1: TAU }, { t: 'l', a: [42, 0], b: [42, 165] },
  ];
  const CLIP_H = 334.5, CY = 121.25, TUBE = 5.3;

  // pontos ao longo do arame, com a direção (para pôr o tubo à volta)
  function samplePath(step) {
    const out = [];
    for (const g of GEOM) {
      const len = g.t === 'l' ? Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) : Math.abs(g.a1 - g.a0) * g.r;
      const n = Math.max(2, Math.round(len / step));
      for (let i = 0; i < n; i++) {
        const u = i / n;
        if (g.t === 'l') {
          const dx = g.b[0] - g.a[0], dy = g.b[1] - g.a[1], l = Math.hypot(dx, dy);
          out.push({ x: g.a[0] + dx * u, y: g.a[1] + dy * u - CY, tx: dx / l, ty: dy / l });
        } else {
          const a = g.a0 + (g.a1 - g.a0) * u, s = Math.sign(g.a1 - g.a0);
          out.push({ x: g.c[0] + Math.cos(a) * g.r, y: g.c[1] + Math.sin(a) * g.r - CY, tx: -Math.sin(a) * s, ty: Math.cos(a) * s });
        }
      }
    }
    return out;
  }

  // ruído barato e estável por partícula
  const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

  function mount(canvas, opts) {
    opts = opts || {};
    const ctx = canvas.getContext('2d');
    const reduce = !!opts.still || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    let W = 0, H = 0, dpr = 1, S = 1, cx = 0, cy = 0;
    function size() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = canvas.getBoundingClientRect();
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      S = Math.min(H * (opts.frac || 0.42), W * 0.6, opts.maxH || 1e9) / CLIP_H;
      cx = W * (opts.cx || 0.5); cy = H * (opts.cy || 0.42);
    }
    size();
    addEventListener('resize', size);

    // o volume: poucos pontos por anel (com ar entre eles), uma nuvem solta à volta e algumas "estrelas"
    const dense = W * H > 420000 ? 1 : 0.85;
    const path = samplePath(3.1 / dense);
    const P = [];
    const add = (p, i, k, rr, th, halo) => {
      const nx = -p.ty, ny = p.tx, h = hash(i * 31 + k * 17);
      P.push({
        x: p.x + nx * Math.cos(th) * rr, y: p.y + ny * Math.cos(th) * rr, z: Math.sin(th) * rr,
        sx: (hash(i + k * 91) - 0.5) * 520, sy: (hash(i * 3 + k) - 0.5) * 620, sz: (hash(i * 5 + k * 7) - 0.5) * 520,
        d: 0.15 + h * 0.9 + (i / path.length) * 0.35, ph: h * TAU,
        s: halo ? 0.5 + hash(i * 11 + k) * 0.6 : 0.6 + Math.pow(hash(i * 11 + k), 2) * 1.6,
        star: !halo && hash(i * 19 + k * 5) > 0.965, halo,
        orb: 0.4 + hash(i * 23 + k) * (halo ? 1.8 : 0.8), os: (0.4 + hash(i * 29 + k)) * (hash(i + k) > 0.5 ? 1 : -1),
        tw: 0.8 + hash(i * 37 + k) * 2.4,
      });
    };
    path.forEach((p, i) => {
      for (let k = 0; k < 4; k++) add(p, i, k, TUBE * (0.45 + 0.55 * Math.sqrt(hash(i * 7 + k * 3))), (k / 4) * TAU + hash(i * 13 + k) * 1.4, false);
      if (hash(i * 41) < 0.5) add(p, i, 9, TUBE * (1.5 + hash(i * 43) * 1.4), hash(i * 47) * TAU, true);
    });
    const dust = Array.from({ length: 90 }, (_, i) => ({ x: (hash(i * 2.1) - 0.5) * 900, y: (hash(i * 4.7) - 0.5) * 1100, z: (hash(i * 9.3) - 0.5) * 700, ph: hash(i) * TAU }));

    const gaze = { x: 0, y: 0, tx: 0, ty: 0 };
    const onTilt = (e) => { if (e.gamma == null) return; gaze.tx = clamp(e.gamma / 28, -1, 1); gaze.ty = clamp((e.beta - 50) / 28, -1, 1); };
    const onPoint = (e) => { const r = canvas.getBoundingClientRect(); gaze.tx = clamp((e.clientX - r.left - cx) / (W / 2), -1, 1); gaze.ty = clamp((e.clientY - r.top - cy) / (H / 2), -1, 1); };
    let wave = -10;
    const onDown = (e) => { onPoint(e); wave = (performance.now() - t0) / 1000; if (navigator.vibrate) navigator.vibrate(8); };
    addEventListener('deviceorientation', onTilt);
    addEventListener('pointermove', onPoint);
    canvas.addEventListener('pointerdown', onDown);

    const ASSEMBLE = 2.6, EYES = 2.75, DONE = 3.1;
    let t0 = performance.now(), raf = 0, done = false;
    // dourado: escuro e quente atrás, claro à frente, quase branco onde a luz bate
    const back = [128, 78, 42], front = [246, 188, 128], hot = [255, 240, 218];
    const accent = opts.accent || [214, 138, 78];
    const warm = front;
    const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

    // manual: o trailer pede cada fotograma num tempo exato (render(t)), sem relógio próprio
    let manualT = 0;
    function frame(ms) {
      const t = opts.manual ? manualT : reduce ? 10 : (ms - t0) / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (opts.lookAt) { const g = opts.lookAt(t); gaze.tx = g.x; gaze.ty = g.y; }
      gaze.x += (gaze.tx - gaze.x) * 0.06; gaze.y += (gaze.ty - gaze.y) * 0.06;

      // luz: um halo suave, só
      const lg = smooth(t / 1.8);
      const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, CLIP_H * S * 1.25);
      halo.addColorStop(0, `rgba(${accent[0]},${accent[1]},${accent[2]},${0.16 * lg})`);
      halo.addColorStop(0.5, `rgba(${accent[0]},${accent[1]},${accent[2]},${0.04 * lg})`);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H);
      // uma luz de cima, larga e suave, que revela o clipe
      const spot = smooth((t - 0.6) / 2.2);
      if (spot > 0 && !opts.noFloor) {
        const top = cy - CLIP_H * S * 1.6, bot = cy + CLIP_H * S * 0.7;
        const lgr = ctx.createLinearGradient(0, top, 0, bot);
        lgr.addColorStop(0, `rgba(255,226,170,${0.10 * spot})`); lgr.addColorStop(1, 'rgba(255,226,170,0)');
        ctx.fillStyle = lgr; ctx.filter = `blur(${Math.round(CLIP_H * S * 0.08)}px)`;
        ctx.beginPath(); ctx.moveTo(cx - CLIP_H * S * 0.12, top); ctx.lineTo(cx + CLIP_H * S * 0.12, top); ctx.lineTo(cx + CLIP_H * S * 0.75, bot); ctx.lineTo(cx - CLIP_H * S * 0.75, bot); ctx.closePath(); ctx.fill(); ctx.filter = 'none';
      }

      // a luz que cai no chão, por baixo do clipe
      const floorY = cy + 176 * S;
      if (spot > 0 && !opts.noFloor) {
        const fp = ctx.createRadialGradient(cx, floorY, 0, cx, floorY, CLIP_H * S * 0.55);
        fp.addColorStop(0, `rgba(${accent[0]},${accent[1]},${accent[2]},${0.16 * spot})`); fp.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save(); ctx.translate(cx, floorY); ctx.scale(1, 0.16); ctx.translate(-cx, -floorY);
        ctx.fillStyle = fp; ctx.beginPath(); ctx.arc(cx, floorY, CLIP_H * S * 0.55, 0, TAU); ctx.fill(); ctx.restore();
      }
      // rotação: chega a rodar e assenta num balanço lento; segue um pouco o olhar
      const settle = smooth(t / ASSEMBLE);
      const yaw = (1 - settle) * 1.9 + Math.sin(t * 0.42) * 0.17 * settle + gaze.x * 0.14;
      const pitch = Math.sin(t * 0.31) * 0.07 + gaze.y * 0.08;
      const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const F = 900; // distância da câmara (perspetiva)
      const proj = (x, y, z) => {
        const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
        const y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
        const k = F / (F + z2);
        return [cx + x1 * k * S, cy + y1 * k * S, z2, k];
      };

      // pó solto, muito discreto
      for (const d of dust) {
        const q = proj(d.x, d.y + Math.sin(t * 0.3 + d.ph) * 8, d.z);
        const a = 0.14 * lg * (0.5 + 0.5 * Math.sin(t * 0.8 + d.ph));
        ctx.fillStyle = `rgba(${front[0]},${front[1]},${front[2]},${a})`;
        ctx.fillRect(q[0], q[1], 1.2 * q[3], 1.2 * q[3]);
      }

      // o reflexo: uma faixa de luz que atravessa o clipe na diagonal (ao formar-se e depois de vez em quando)
      const sweepAt = t < 9 ? (t - 2.35) / 1.15 : ((t - 9) % 7) / 1.3;
      const sweepOn = sweepAt > -0.2 && sweepAt < 1.2;
      const band = -1.2 + sweepAt * 2.6; // posição ao longo da diagonal, em unidades do clipe
      // as partículas do clipe
      const wv = t - wave;
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        const u = expo((t - p.d * 0.9) / 1.6);
        if (u <= 0) continue;
        // caminho curvo: a nuvem gira à volta do eixo vertical enquanto se junta
        const sw = (1 - u) * 1.4, cs = Math.cos(sw), sn = Math.sin(sw);
        const bx = p.sx * cs + p.sz * sn, bz = -p.sx * sn + p.sz * cs;
        let x = bx + (p.x - bx) * u, y = p.sy + (p.y - p.sy) * u, z = bz + (p.z - bz) * u;
        // cada ponto anda numa pequena órbita própria: o clipe nunca está parado
        const oa = t * p.os + p.ph;
        x += Math.cos(oa) * p.orb * settle; y += Math.sin(oa * 1.3) * p.orb * settle; z += Math.sin(oa) * p.orb * settle;
        if (wv > 0 && wv < 1.6) {
          const r0 = Math.hypot(p.x, p.y) || 1, dist = r0 / 260, ph = wv * 2.2 - dist;
          const w = Math.sin(ph * TAU) * Math.max(0, 1 - Math.abs(ph) * 2) * (1 - wv / 1.6);
          x += (p.x / r0) * w * 9; z += w * 14;
        }
        const q = proj(x, y, z);
        const depth = clamp(0.5 - q[2] / (TUBE * 6 + 40 * (1 - u)), 0, 1);
        const tw = 0.62 + 0.38 * Math.sin(t * p.tw + p.ph);
        let a = Math.min(1, u * 1.4) * (0.3 + 0.7 * depth) * tw * (p.halo ? 0.38 : 1);
        const sz = (0.7 + 0.9 * depth) * p.s * q[3] * Math.max(0.85, S * 1.2) * (1 + (sweepOn ? 0 : 0));
        let lit = 0;
        if (sweepOn) { const dd = (p.x * 0.55 + p.y) / 190 - band; lit = Math.exp(-dd * dd * 26) * (p.halo ? 0.5 : 1); }
        const c3 = mix(mix(back, front, depth), hot, lit * 0.85);
        a = Math.min(1, a * (1 + lit * 1.4));
        const col = `${c3[0] | 0},${c3[1] | 0},${c3[2] | 0}`;
        if (p.star) {
          // um brilho macio à volta das partículas mais fortes
          const gr = sz * 3.2;
          const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], gr);
          g.addColorStop(0, `rgba(${col},${0.35 * a})`); g.addColorStop(1, `rgba(${col},0)`);
          ctx.fillStyle = g; ctx.fillRect(q[0] - gr, q[1] - gr, gr * 2, gr * 2);
          a = Math.min(1, a * 1.3);
        }
        // profundidade de campo: o que está atrás fica maior e desfocado
        const blur = depth < 0.3 ? (0.3 - depth) / 0.3 : 0;
        ctx.fillStyle = `rgba(${col},${a * (1 - blur * 0.55)})`;
        ctx.beginPath(); ctx.arc(q[0], q[1], sz * (0.62 + blur * 0.9), 0, TAU); ctx.fill();
        // o reflexo no chão, a desvanecer
        if (!opts.noFloor && u > 0.6) {
          const ry = 2 * 176 - y, fall = (ry - 176) / 150;
          if (fall < 1) {
            const r = proj(x, ry, z);
            ctx.fillStyle = `rgba(${col},${a * 0.13 * (1 - fall) * (u - 0.6) / 0.4})`;
            ctx.beginPath(); ctx.arc(r[0], r[1], sz * 0.7, 0, TAU); ctx.fill();
          }
        }
      }

      // olhos: aparecem quando o clipe está formado, piscam e seguem
      const eo = smooth((t - EYES) / 0.45);
      if (eo > 0) {
        const cyc = t % 4.6, blink = cyc > 4.42 ? Math.abs(Math.cos((cyc - 4.42) * 17)) : 1;
        for (const ex of [-9.6, 9.6]) {
          const q = proj(ex, 36 - CY, -TUBE * 1.4);
          const k = q[3] * S;
          const rx = 7.2 * k * eo, ry = 9.8 * k * eo * (0.1 + 0.9 * blink);
          ctx.save(); ctx.translate(q[0], q[1]);
          ctx.shadowColor = 'rgba(255,240,215,.35)'; ctx.shadowBlur = 10 * k;
          ctx.fillStyle = '#fbf8f1'; ctx.beginPath(); ctx.ellipse(0, 0, rx, Math.max(0.5, ry), 0, 0, TAU); ctx.fill();
          ctx.shadowBlur = 0;
          if (blink > 0.4 && eo > 0.5) {
            ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.clip();
            const px = gaze.x * 2.9 * k, py = (gaze.y * 3.4 + 1.1) * k;
            ctx.fillStyle = '#121010'; ctx.beginPath(); ctx.ellipse(px, py, 4.1 * k, 4.4 * k * blink, 0, 0, TAU); ctx.fill();
            ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px + 1.4 * k, py - 1.6 * k, 1.15 * k, 0, TAU); ctx.fill();
          }
          ctx.restore();
        }
      }

      if (!done && t > DONE) { done = true; opts.onDone && opts.onDone(); }
      if (!opts.manual) raf = requestAnimationFrame(frame);
    }
    if (!opts.manual) raf = requestAnimationFrame(frame);
    return {
      render(t) { manualT = t; frame(0); },
      resize: size,
      replay() { t0 = performance.now(); done = false; },
      stop() { cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('deviceorientation', onTilt); removeEventListener('pointermove', onPoint); canvas.removeEventListener('pointerdown', onDown); },
    };
  }

  window.ClipyIntro = { mount };
})();
