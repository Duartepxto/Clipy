// Banda sonora do trailer, sintetizada aqui (sem samples nem licenças): um drone na abertura,
// toques quando as frases aparecem, a explosão, o brilho quando o clipe se forma, um sino quando
// abre os olhos e depois um groove calmo em lá menor até ao acorde final.
// Uso: node scripts/trailer-audio.mjs <saída.wav> [duração]
import { writeFileSync } from 'node:fs';

const SR = 48000;
const DUR = Number(process.argv[3]) || 62;
const N = Math.round(SR * DUR);
const L = new Float32Array(N), Rr = new Float32Array(N);
const send = new Float32Array(N); // envio para a reverb
const TAU = Math.PI * 2;
const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
let seed = 1234567;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

function add(i, l, r, rev = 0) { if (i < 0 || i >= N) return; L[i] += l; Rr[i] += r; send[i] += (l + r) * 0.5 * rev; }
const env = (t, a, d, s, r, len) => (t < a ? t / a : t < a + d ? 1 - (1 - s) * ((t - a) / d) : t < len ? s : Math.max(0, s * (1 - (t - len) / r)));

// ── instrumentos ──
function pad(start, len, notes, vol = 0.05, bright = 1400) {
  const i0 = Math.round(start * SR), n = Math.round((len + 1.6) * SR);
  const ph = notes.map(() => [rnd(), rnd(), rnd()]);
  let lpL = 0, lpR = 0;
  for (let k = 0; k < n; k++) {
    const t = k / SR, e = env(t, 0.9, 0.6, 0.85, 1.5, len);
    if (e <= 0 && t > len) break;
    let sl = 0, sr = 0;
    notes.forEach((m, j) => {
      const f = midi(m);
      for (let v = 0; v < 3; v++) {
        const det = f * (1 + (v - 1) * 0.0045);
        ph[j][v] = (ph[j][v] + det / SR) % 1;
        const saw = 2 * ph[j][v] - 1;
        if (v === 0) sl += saw; else if (v === 2) sr += saw; else { sl += saw * 0.5; sr += saw * 0.5; }
      }
    });
    const cut = bright * (0.7 + 0.3 * Math.sin(t * 0.6));
    const a = 1 - Math.exp(-TAU * cut / SR);
    lpL += a * (sl - lpL); lpR += a * (sr - lpR);
    add(i0 + k, lpL * vol * e / notes.length, lpR * vol * e / notes.length, 0.7);
  }
}
function pluck(start, m, vol = 0.1, dec = 2.6, pan = 0, rev = 0.4) {
  const i0 = Math.round(start * SR), f = midi(m), n = Math.round(SR * 1.6);
  for (let k = 0; k < n; k++) {
    const t = k / SR, e = Math.min(1, t / 0.004) * Math.exp(-t * dec);
    const s = (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * 2 * f * t) * Math.exp(-t * 6) + 0.12 * Math.sin(TAU * 3 * f * t) * Math.exp(-t * 9)) * e * vol;
    add(i0 + k, s * (1 - pan) * 0.9, s * (1 + pan) * 0.9, rev);
  }
}
function bell(start, m, vol = 0.12) {
  const i0 = Math.round(start * SR), f = midi(m), n = Math.round(SR * 5);
  const parts = [[1, 1, 1.2], [2.76, 0.5, 2.2], [5.4, 0.25, 3.5], [8.93, 0.12, 5]];
  for (let k = 0; k < n; k++) {
    const t = k / SR; let s = 0;
    for (const [r, a, d] of parts) s += Math.sin(TAU * f * r * t) * a * Math.exp(-t * d);
    s *= Math.min(1, t / 0.002) * vol;
    add(i0 + k, s, s, 0.9);
  }
}
function kick(start, vol = 0.32) {
  const i0 = Math.round(start * SR), n = Math.round(SR * 0.45);
  let ph = 0;
  for (let k = 0; k < n; k++) {
    const t = k / SR, f = 46 + 110 * Math.exp(-t * 30);
    ph += TAU * f / SR;
    const s = Math.sin(ph) * Math.exp(-t * 7) * vol;
    add(i0 + k, s, s, 0.05);
  }
}
function boom(start, vol = 0.4) {
  const i0 = Math.round(start * SR), n = Math.round(SR * 2.4);
  let ph = 0;
  for (let k = 0; k < n; k++) {
    const t = k / SR, f = 38 + 60 * Math.exp(-t * 8);
    ph += TAU * f / SR;
    const s = Math.sin(ph) * Math.exp(-t * 1.6) * Math.min(1, t / 0.01) * vol;
    add(i0 + k, s, s, 0.25);
  }
}
function hat(start, vol = 0.03) {
  const i0 = Math.round(start * SR), n = Math.round(SR * 0.08);
  let prev = 0;
  for (let k = 0; k < n; k++) {
    const t = k / SR, w = rnd() * 2 - 1, hp = w - prev; prev = w;
    const s = hp * Math.exp(-t * 60) * vol;
    add(i0 + k, s * 0.8, s * 1.2, 0.15);
  }
}
/** Sopro de ruído com filtro que varre (subida > 0, descida < 0). */
function whoosh(start, len, vol = 0.12, dir = 1) {
  const i0 = Math.round(start * SR), n = Math.round(len * SR);
  let lp = 0, lp2 = 0;
  for (let k = 0; k < n; k++) {
    const u = k / n, shape = dir > 0 ? Math.pow(u, 2) * (1 - Math.pow(u, 8)) : Math.pow(1 - u, 2.4);
    const cut = dir > 0 ? 300 + 6000 * u * u : 7000 * Math.pow(1 - u, 2) + 150;
    const a = 1 - Math.exp(-TAU * cut / SR);
    const w = rnd() * 2 - 1; lp += a * (w - lp); lp2 += a * (lp - lp2);
    const s = lp2 * shape * vol * 2.2;
    add(i0 + k, s * (0.8 + 0.2 * Math.sin(u * 9)), s * (0.8 + 0.2 * Math.cos(u * 9)), 0.5);
  }
}
function drone(start, len, m, vol = 0.07) {
  const i0 = Math.round(start * SR), n = Math.round(len * SR), f = midi(m);
  for (let k = 0; k < n; k++) {
    const t = k / SR, e = Math.min(1, t / 2.5) * Math.min(1, (len - t) / 1.5);
    const s = (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * 2.003 * f * t) * (0.5 + 0.5 * Math.sin(t * 0.8))) * e * vol;
    add(i0 + k, s, s, 0.4);
  }
}
function bass(start, len, m, vol = 0.12) {
  const i0 = Math.round(start * SR), n = Math.round(len * SR), f = midi(m);
  let ph = 0, lp = 0;
  for (let k = 0; k < n; k++) {
    const t = k / SR, e = Math.min(1, t / 0.01) * Math.exp(-t * 2.2) * Math.min(1, (len - t) / 0.03);
    ph = (ph + f / SR) % 1;
    const raw = Math.sin(TAU * ph) + 0.3 * (2 * ph - 1);
    lp += 0.08 * (raw - lp);
    add(i0 + k, lp * e * vol, lp * e * vol, 0.05);
  }
}

// ── arranjo ("A Edição Bronze", 76 s; ver docs/TRAILER.md) ──
// Mais calmo do que um groove: a voz manda, a música assenta por baixo.
const beat = 60 / 84;
// 1 · frases soltas: um drone e um toque por frase
drone(0, 8, 33, 0.055);
drone(0.3, 7.5, 45, 0.022);
[0.6, 2.4, 4.2].forEach((t, i) => pluck(t + 0.1, [76, 74, 71][i], 0.06, 3.2, (i - 1) * 0.4, 0.7));
// 2 · a luz acende e o Clipy forma-se: brilho a subir, o sino quando abre os olhos
whoosh(6.4, 1.6, 0.06, 1);
for (let i = 0; i < 18; i++) pluck(7 + i * 0.15, 79 + [0, 3, 7, 10, 12][i % 5], 0.012 + i * 0.0015, 6, Math.sin(i * 1.3) * 0.6, 0.85);
bell(9.75, 81, 0.1);
bell(9.77, 88, 0.035);
boom(9.75, 0.22);
pad(9.75, 5.2, [45, 52, 59, 60, 64], 0.05, 1500);
whoosh(14.3, 1.1, 0.1, 1);
// 3–7 · a app: Am9 · Fmaj7 · C · G6, suave, a dois compassos por acorde
const CH = [
  { root: 45, tones: [57, 60, 64, 67, 71] }, { root: 41, tones: [53, 57, 60, 64, 69] },
  { root: 48, tones: [55, 60, 64, 67, 72] }, { root: 43, tones: [55, 59, 62, 64, 67] },
];
const g0 = 15, gEnd = 58;
for (let bar = 0, t = g0; t < gEnd - 0.01; bar++, t += beat * 4) {
  const c = CH[Math.floor(bar / 2) % 4];
  if (bar % 2 === 0) pad(t, Math.min(beat * 8, gEnd - t), c.tones.slice(0, 4), 0.042, 1300 + (bar % 4) * 150);
  for (let b = 0; b < 4; b++) {
    const tb = t + b * beat;
    if (tb >= gEnd) break;
    kick(tb, b === 0 ? 0.16 : 0.1);
    hat(tb + beat / 2, 0.016);
    bass(tb, beat * 0.9, c.root + (b === 3 ? 7 : 0), 0.09);
    const note = c.tones[(b + bar) % c.tones.length] + 12;
    pluck(tb, note, 0.026, 4, (b % 2 ? 0.45 : -0.45), 0.6);
    pluck(tb + beat * 0.75, note, 0.009, 4, (b % 2 ? -0.45 : 0.45), 0.7);
  }
}
for (const t of [24, 32, 39, 46]) { whoosh(t - 0.7, 0.9, 0.06, 1); boom(t, 0.08); }
// 8 · papel: só um acorde e três toques nos números
whoosh(57.4, 0.9, 0.08, 1);
pad(58, 7, [48, 55, 59, 62, 64], 0.045, 1700);
[59, 59.35, 59.7].forEach((t, i) => pluck(t, 84 + [0, 4, 7][i], 0.045, 3, (i - 1) * 0.5, 0.6));
// 9 · o fim: a luz volta, o Clipy forma-se outra vez e tudo resolve
whoosh(64.4, 1.4, 0.07, 1);
for (let i = 0; i < 16; i++) pluck(65 + i * 0.16, 79 + [0, 3, 7, 12][i % 4], 0.011 + i * 0.0015, 6, Math.sin(i) * 0.6, 0.85);
bell(67.75, 81, 0.09);
boom(67.75, 0.25);
pad(67.75, 6.6, [41, 53, 57, 60, 64], 0.05, 1500);
pad(71.2, 4, [45, 52, 57, 60, 64], 0.045, 1600);
bell(69.2, 84, 0.06);
bell(69.25, 79, 0.04);
drone(67.75, 8, 33, 0.035);

// ── reverb (Schroeder: 4 pentes + 2 passa-tudo) e mistura ──
function reverb(input) {
  const combs = [1557, 1617, 1491, 1422].map((d) => ({ buf: new Float32Array(Math.round(d * SR / 44100)), i: 0, fb: 0.84, lp: 0 }));
  const aps = [556, 441].map((d) => ({ buf: new Float32Array(Math.round(d * SR / 44100)), i: 0 }));
  const outL = new Float32Array(N), outR = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    let s = 0;
    for (const c of combs) { const y = c.buf[c.i]; c.lp = y * 0.7 + c.lp * 0.3; c.buf[c.i] = input[k] + c.lp * c.fb; c.i = (c.i + 1) % c.buf.length; s += y; }
    s *= 0.25;
    for (const a of aps) { const y = a.buf[a.i]; const x = s + y * 0.5; a.buf[a.i] = x; a.i = (a.i + 1) % a.buf.length; s = y - x * 0.5; }
    outL[k] = s; outR[k] = s;
  }
  // abre a reverb no estéreo com um atraso pequeno à direita
  const d = Math.round(0.011 * SR);
  for (let k = N - 1; k >= d; k--) outR[k] = outR[k - d];
  return [outL, outR];
}
const [rvL, rvR] = reverb(send);
let peak = 0;
for (let k = 0; k < N; k++) {
  L[k] = Math.tanh((L[k] + rvL[k] * 0.55) * 1.45);
  Rr[k] = Math.tanh((Rr[k] + rvR[k] * 0.55) * 1.45);
  peak = Math.max(peak, Math.abs(L[k]), Math.abs(Rr[k]));
}
const gain = 0.89 / (peak || 1);
// saída e entrada suaves
for (let k = 0; k < N; k++) { const t = k / SR, f = Math.min(1, t / 0.05) * Math.min(1, (DUR - t) / 0.8); L[k] *= gain * f; Rr[k] *= gain * f; }

// WAV 16 bits estéreo
const buf = Buffer.alloc(44 + N * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
for (let k = 0; k < N; k++) { buf.writeInt16LE(Math.round(L[k] * 32767), 44 + k * 4); buf.writeInt16LE(Math.round(Rr[k] * 32767), 46 + k * 4); }
writeFileSync(process.argv[2] || 'trailer.wav', buf);
console.log('banda sonora:', process.argv[2] || 'trailer.wav');
