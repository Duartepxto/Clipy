/*
 * Clipy — a intro do telemóvel.
 *
 * Acende-se uma luz âmbar no escuro, chega pó, e centenas de partículas entram num
 * vórtice que as leva ao desenho do clipe. Onde aterram, o arame acende-se. No fim:
 * flash, onda de choque, um risco de luz, os olhos abrem-se e o clipe fica vivo
 * (brilho a correr, raios a rodar, faíscas em órbita, olhos que seguem o telemóvel).
 * Tocar faz o clipe rebentar em partículas e voltar a juntar-se.
 *
 *   const intro = ClipyIntro.mount(canvas, { onDone() {} });  intro.burst();  intro.stop();
 *
 * Script simples (sem módulos): serve a página local da app Android e a app web.
 */
(function () {
  const PI = Math.PI, TAU = PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeIO = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const rnd = (a, b) => a + Math.random() * (b - a);

  // o desenho do clipe (o mesmo dos ícones), em unidades de 334.5 de altura
  const GEOM = [
    { t: 'l', a: [-27, 190], b: [-27, 0] }, { t: 'a', c: [0, 0], r: 27, a0: PI, a1: TAU }, { t: 'l', a: [27, 0], b: [27, 250] },
    { t: 'a', c: [-7.5, 250], r: 34.5, a0: 0, a1: PI }, { t: 'l', a: [-42, 250], b: [-42, 0] }, { t: 'a', c: [0, 0], r: 42, a0: PI, a1: TAU }, { t: 'l', a: [42, 0], b: [42, 165] },
  ];
  const CLIP_H = 334.5, CY = 121.25, WIRE = 8.6;
  const PATH = (() => {
    const pts = [];
    for (const g of GEOM) {
      const len = g.t === 'l' ? Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) : Math.abs(g.a1 - g.a0) * g.r;
      const n = Math.max(2, Math.ceil(len / 2));
      for (let i = pts.length ? 1 : 0; i <= n; i++) {
        const u = i / n;
        pts.push(g.t === 'l' ? [g.a[0] + (g.b[0] - g.a[0]) * u, g.a[1] + (g.b[1] - g.a[1]) * u - CY]
          : [g.c[0] + Math.cos(g.a0 + (g.a1 - g.a0) * u) * g.r, g.c[1] + Math.sin(g.a0 + (g.a1 - g.a0) * u) * g.r - CY]);
      }
    }
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, cum, len: cum[cum.length - 1] };
  })();
  const at = (d) => { // ponto a uma distância d ao longo do arame
    const { pts, cum } = PATH;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < d) lo = m + 1; else hi = m; }
    const i = Math.max(1, lo), u = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u];
  };

  // tempos (segundos)
  const T = { glow: 0.0, swarm: 0.35, land: 1.55, wire: 2.55, flash: 2.6, eyes: 2.95, done: 3.3 };

  function mount(canvas, opts) {
    opts = opts || {};
    const ctx = canvas.getContext('2d');
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const accent = opts.accent || [242, 166, 64];
    const A = (a) => `rgba(${accent[0]},${accent[1]},${accent[2]},${a})`;
    let W = 0, H = 0, dpr = 1, S = 1, cx = 0, cy = 0;
    let t0 = performance.now(), raf = 0, done = false, burstAt = -10;
    const gaze = { x: 0, y: 0, tx: 0, ty: 0 };

    function size() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = canvas.getBoundingClientRect();
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      S = Math.min(H * (opts.frac || 0.46), W * 0.62) / CLIP_H;
      cx = W / 2; cy = H * (opts.cy || 0.5);
    }
    size();
    addEventListener('resize', size);

    // partículas do enxame: cada uma tem um lugar no arame
    const N = opts.count || (W * H > 500000 ? 1100 : 820);
    const swarm = [];
    for (let i = 0; i < N; i++) {
      const d = (i / N) * PATH.len + rnd(-1, 1);
      const a = rnd(0, TAU), r = rnd(0.75, 1.25);
      swarm.push({ d, a, r, spin: rnd(2.2, 3.6) * (Math.random() < 0.5 ? 1 : 1), delay: rnd(0, 0.55) + (d / PATH.len) * 0.35, dur: rnd(0.9, 1.25), size: rnd(0.7, 1.8), hue: Math.random(), jit: [rnd(-2.5, 2.5), rnd(-2.5, 2.5)], px: 0, py: 0 });
    }
    // pó ambiente (três profundidades) e faíscas em órbita
    const dust = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), z: rnd(0.2, 1), v: rnd(0.004, 0.018), ph: rnd(0, TAU) }));
    const embers = Array.from({ length: 26 }, () => ({ a: rnd(0, TAU), r: rnd(0.7, 1.35), v: rnd(0.12, 0.35) * (Math.random() < 0.5 ? -1 : 1), z: rnd(0.3, 1), ph: rnd(0, TAU) }));
    let sparks = [];

    // olhos: inclinação do telemóvel ou o dedo
    const onTilt = (e) => { if (e.gamma == null) return; gaze.tx = clamp(e.gamma / 30, -1, 1); gaze.ty = clamp((e.beta - 45) / 30, -1, 1); };
    const onPoint = (e) => { const r = canvas.getBoundingClientRect(); gaze.tx = clamp((e.clientX - r.left - cx) / (W / 2), -1, 1); gaze.ty = clamp((e.clientY - r.top - cy) / (H / 2), -1, 1); };
    addEventListener('deviceorientation', onTilt);
    addEventListener('pointermove', onPoint);
    canvas.addEventListener('pointerdown', (e) => { onPoint(e); burst(); });

    const toScreen = (p) => [cx + p[0] * S, cy + p[1] * S];

    function burst() {
      const now = (performance.now() - t0) / 1000;
      if (now < T.done) return;
      burstAt = now;
      for (let i = 0; i < 70; i++) {
        const p = toScreen(at(Math.random() * PATH.len)), a = rnd(0, TAU), v = rnd(60, 260);
        sparks.push({ x: p[0], y: p[1], vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.5, 1.1), age: 0 });
      }
      if (navigator.vibrate) navigator.vibrate(12);
    }

    function wirePath(from, to) {
      const { pts, cum } = PATH;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < pts.length; i++) {
        if (cum[i] < from) continue;
        if (cum[i] > to) { const p = toScreen(at(to)); ctx.lineTo(p[0], p[1]); break; }
        const p = toScreen(pts[i]);
        if (!started) { const q = toScreen(at(from)); ctx.moveTo(q[0], q[1]); started = true; }
        ctx.lineTo(p[0], p[1]);
      }
    }

    function frame(ms) {
      const t = reduce ? 9 : (ms - t0) / 1000;
      const dt = 1 / 60;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const live = t > T.done;
      const sinceBurst = t - burstAt;
      const reform = sinceBurst < 1.1 ? sinceBurst / 1.1 : 1; // depois de um toque, o arame refaz-se

      // 1. a luz: acende-se e respira
      const g = ease((t - T.glow) / 1.2) * (0.85 + 0.15 * Math.sin(t * 1.3));
      let rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.62);
      rg.addColorStop(0, A(0.30 * g)); rg.addColorStop(0.35, A(0.10 * g)); rg.addColorStop(1, A(0));
      ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);

      ctx.globalCompositeOperation = 'lighter';

      // 2. raios de luz a rodar devagar atrás do clipe
      const rays = ease((t - T.flash) / 1.4);
      if (rays > 0) {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.06);
        const R = Math.max(W, H) * 0.75;
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * TAU, w = 0.05 + 0.04 * Math.sin(i * 2.3);
          const lg = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
          lg.addColorStop(0, A(0.10 * rays)); lg.addColorStop(1, A(0));
          ctx.fillStyle = lg;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, a - w, a + w); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      }

      // 3. pó ambiente, em três profundidades, com paralaxe
      const dIn = ease(t / 1.5);
      for (const p of dust) {
        p.y -= p.v * dt * p.z; if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
        const x = p.x * W + gaze.x * 14 * p.z, y = p.y * H + gaze.y * 10 * p.z;
        const a = (0.10 + 0.25 * p.z) * dIn * (0.6 + 0.4 * Math.sin(t * 2 + p.ph));
        ctx.fillStyle = `rgba(255,236,205,${a})`;
        ctx.beginPath(); ctx.arc(x, y, 0.5 + p.z * 1.1, 0, TAU); ctx.fill();
      }

      // 4. o enxame: vórtice até ao arame, com rasto
      if (!live || sinceBurst < 1.2) {
        for (const p of swarm) {
          let u = live ? ease(reform * 1.15 - (p.d / PATH.len) * 0.15) : (t - T.swarm - p.delay) / p.dur;
          if (u <= 0 && !live) continue;
          u = clamp(u, 0, 1);
          const e = easeIO(u);
          const tgt = toScreen([at(p.d)[0] + p.jit[0] * (1 - e), at(p.d)[1] + p.jit[1] * (1 - e)]);
          const R0 = Math.max(W, H) * 0.62 * p.r;
          const ang = p.a + p.spin * (1 - e) * PI;
          const rad = R0 * Math.pow(1 - e, 1.4);
          const x = tgt[0] * e + (cx + Math.cos(ang) * rad) * (1 - e);
          const y = tgt[1] * e + (cy + Math.sin(ang) * rad * 0.85) * (1 - e);
          const fade = u >= 1 ? clamp(1 - ((live ? sinceBurst - 0.9 : t - T.land - p.delay - p.dur + 1) / 0.35), 0, 1) : 1;
          if (fade <= 0) { p.px = x; p.py = y; continue; }
          const a = Math.min(1, u * 3) * fade;
          if (p.px) {
            ctx.strokeStyle = p.hue > 0.82 ? `rgba(255,255,255,${0.55 * a})` : A(0.6 * a);
            ctx.lineWidth = p.size; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(p.px, p.py); ctx.lineTo(x, y); ctx.stroke();
          }
          ctx.fillStyle = p.hue > 0.82 ? `rgba(255,255,255,${a})` : `rgba(255,214,150,${a})`;
          ctx.beginPath(); ctx.arc(x, y, p.size * 0.9, 0, TAU); ctx.fill();
          p.px = x; p.py = y;
        }
      }

      // 5. o arame acende-se por onde as partículas aterram
      ctx.globalCompositeOperation = 'source-over';
      const reveal = live ? (sinceBurst < 1.1 ? easeIO(reform) : 1) : easeIO((t - T.land) / (T.wire - T.land));
      if (reveal > 0) {
        const L = PATH.len * reveal;
        // brilho por baixo
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        wirePath(0, L); ctx.strokeStyle = A(0.2); ctx.lineWidth = WIRE * S * 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.filter = `blur(${Math.round(6 * S + 2)}px)`; ctx.stroke(); ctx.filter = 'none';
        ctx.restore();
        // metal
        const mg = ctx.createLinearGradient(cx - 45 * S, 0, cx + 45 * S, 0);
        mg.addColorStop(0, '#8f8a80'); mg.addColorStop(0.38, '#f7f2e8'); mg.addColorStop(0.55, '#d9d3c6'); mg.addColorStop(1, '#7c776d');
        wirePath(0, L); ctx.strokeStyle = mg; ctx.lineWidth = WIRE * S * 1.45; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
        ctx.save(); ctx.translate(-1.6 * S, -1 * S);
        wirePath(0, L); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = WIRE * S * 0.32; ctx.stroke();
        ctx.restore();
        // a ponta que está a acender
        if (reveal < 1) {
          const p = toScreen(at(L));
          const hg = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], 26 * S + 8);
          hg.addColorStop(0, 'rgba(255,255,255,.95)'); hg.addColorStop(0.3, A(0.6)); hg.addColorStop(1, A(0));
          ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(p[0], p[1], 26 * S + 8, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
        }
        // brilho especular a correr
        if (live || t > T.wire) {
          const k = ((t - T.wire) * 0.42) % 1.6;
          if (k < 1) {
            const c = k * PATH.len;
            ctx.save(); ctx.globalCompositeOperation = 'lighter';
            wirePath(Math.max(0, c - PATH.len * 0.08), Math.min(L, c + PATH.len * 0.08));
            ctx.strokeStyle = 'rgba(255,250,235,.55)'; ctx.lineWidth = WIRE * S * 1.1; ctx.stroke();
            ctx.restore();
          }
        }
      }

      // 6. flash, onda de choque e risco de luz
      const f = (t - T.flash) / 0.9;
      if (f > 0 && f < 1 && !reduce) {
        ctx.globalCompositeOperation = 'lighter';
        const fa = Math.pow(1 - f, 2.2);
        const fg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.7);
        fg.addColorStop(0, `rgba(255,248,230,${0.85 * fa})`); fg.addColorStop(0.25, A(0.35 * fa)); fg.addColorStop(1, A(0));
        ctx.fillStyle = fg; ctx.fillRect(0, 0, W, H);
        const rr = ease(f) * Math.max(W, H) * 0.6;
        ctx.strokeStyle = `rgba(255,236,200,${0.7 * (1 - f)})`; ctx.lineWidth = 2 + 6 * (1 - f);
        ctx.beginPath(); ctx.ellipse(cx, cy, rr, rr * 0.92, 0, 0, TAU); ctx.stroke();
        const sg = ctx.createLinearGradient(0, cy, W, cy);
        sg.addColorStop(0, A(0)); sg.addColorStop(0.5, `rgba(255,255,255,${0.8 * fa})`); sg.addColorStop(1, A(0));
        ctx.fillStyle = sg; ctx.fillRect(0, cy - 1.5 - 3 * fa, W, 3 + 6 * fa);
        ctx.globalCompositeOperation = 'source-over';
      }

      // 7. faíscas em órbita e faíscas do toque
      ctx.globalCompositeOperation = 'lighter';
      const eo = ease((t - T.flash) / 1.2);
      if (eo > 0) for (const p of embers) {
        p.a += p.v * dt;
        const R = CLIP_H * 0.62 * S * p.r;
        const x = cx + Math.cos(p.a) * R * 0.75, y = cy + Math.sin(p.a) * R;
        const a = eo * (0.35 + 0.45 * Math.sin(t * 3 + p.ph)) * p.z;
        const sg2 = ctx.createRadialGradient(x, y, 0, x, y, 6 * p.z + 2);
        sg2.addColorStop(0, `rgba(255,240,210,${a})`); sg2.addColorStop(1, A(0));
        ctx.fillStyle = sg2; ctx.beginPath(); ctx.arc(x, y, 6 * p.z + 2, 0, TAU); ctx.fill();
      }
      sparks = sparks.filter((s) => (s.age += dt) < s.life);
      for (const s of sparks) {
        s.vx *= 0.95; s.vy = s.vy * 0.95 + 40 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
        const a = 1 - s.age / s.life;
        ctx.strokeStyle = A(a); ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';

      // 8. os olhos: abrem, piscam e seguem
      gaze.x += (gaze.tx - gaze.x) * 0.08; gaze.y += (gaze.ty - gaze.y) * 0.08;
      const open = ease((t - T.eyes) / 0.35);
      if (open > 0 && reveal > 0.98) {
        const bl = (t % 4.3) > 4.15 ? 0.12 : 1;
        const squint = sinceBurst < 0.4 ? 0.25 : 1;
        for (const ex of [-9.6, 9.6]) {
          const p = toScreen([ex, 36 - CY]);
          const pop = Math.min(1, open * 1.15);
          const ry = 10.4 * S * pop * bl * squint, rx = 7.6 * S * pop;
          ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 4 * S; ctx.shadowOffsetY = 1.2 * S;
          ctx.fillStyle = '#fbf8f1'; ctx.beginPath(); ctx.ellipse(p[0], p[1], rx, Math.max(0.6, ry), 0, 0, TAU); ctx.fill();
          ctx.restore();
          if (ry > 3 * S) {
            ctx.save(); ctx.beginPath(); ctx.ellipse(p[0], p[1], rx, ry, 0, 0, TAU); ctx.clip();
            const px = p[0] + gaze.x * 3.1 * S, py = p[1] + (gaze.y * 3.6 + 1.2) * S;
            ctx.fillStyle = '#14120e'; ctx.beginPath(); ctx.ellipse(px, py, 4.3 * S, 4.6 * S, 0, 0, TAU); ctx.fill();
            ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px + 1.5 * S, py - 1.7 * S, 1.25 * S, 0, TAU); ctx.fill();
            ctx.restore();
          }
        }
      }

      if (!done && t > T.done) { done = true; opts.onDone && opts.onDone(); }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return {
      burst,
      replay() { t0 = performance.now(); done = false; for (const p of swarm) p.px = 0; },
      stop() { cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('deviceorientation', onTilt); removeEventListener('pointermove', onPoint); },
    };
  }

  window.ClipyIntro = { mount };
})();
