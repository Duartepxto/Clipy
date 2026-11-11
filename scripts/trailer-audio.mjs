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

// ── arranjo ──
const beat = 60 / 96;
// abertura
drone(0, 9.5, 33, 0.06);
drone(0.2, 9.0, 45, 0.025);
[0.35, 1.45, 2.55].forEach((t, i) => { pluck(t + 0.05, [76, 74, 72][i], 0.07, 3.5, (i - 1) * 0.4, 0.6); kick(t + 0.05, 0.12); });
whoosh(3.2, 0.95, 0.08, 1);
boom(4.15, 0.3);
whoosh(4.15, 1.6, 0.18, -1);
// o clipe forma-se: brilho a subir e o sino dos olhos
whoosh(5.4, 1.8, 0.07, 1);
for (let i = 0; i < 14; i++) pluck(5.4 + i * 0.12, 81 + [0, 3, 7, 12][i % 4], 0.018 + i * 0.002, 6, Math.sin(i) * 0.6, 0.8);
bell(7.05, 81, 0.11);
bell(7.07, 88, 0.04);
// o título
boom(9.7, 0.3);
pad(9.7, 5.2, [45, 52, 59, 60, 64], 0.06, 1600);
bell(9.75, 76, 0.05);
whoosh(14.3, 1.2, 0.14, 1);
// groove: Am9 · Fmaj7 · C · G6, dois compassos cada
const CH = [
  { root: 45, tones: [57, 60, 64, 67, 71] }, { root: 41, tones: [53, 57, 60, 64, 69] },
  { root: 48, tones: [55, 60, 64, 67, 72] }, { root: 43, tones: [55, 59, 62, 64, 67] },
];
const g0 = 15.6, gEnd = 55.2;
for (let bar = 0, t = g0; t < gEnd - 0.01; bar++, t += beat * 4) {
  const c = CH[Math.floor(bar / 2) % 4];
  if (bar % 2 === 0) pad(t, Math.min(beat * 8, gEnd - t), c.tones.slice(0, 4), 0.05, 1500 + (bar % 4) * 200);
  for (let b = 0; b < 4; b++) {
    const tb = t + b * beat;
    if (tb >= gEnd) break;
    kick(tb, b === 0 ? 0.3 : 0.22);
    hat(tb + beat / 2, 0.035);
    if (b % 2 === 1) hat(tb, 0.018);
    bass(tb, beat * 0.9, c.root + (b === 3 ? 7 : 0), 0.13);
    bass(tb + beat * 0.5, beat * 0.4, c.root + 12, 0.05);
    // arpejo em colcheias, com eco
    for (let e = 0; e < 2; e++) {
      const te = tb + e * beat / 2;
      if (te >= gEnd) break;
      const note = c.tones[(b * 2 + e + bar) % c.tones.length] + 12;
      pluck(te, note, 0.04, 4, ((b * 2 + e) % 2 ? 0.45 : -0.45), 0.5);
      pluck(te + beat * 0.75, note, 0.014, 4, ((b * 2 + e) % 2 ? -0.45 : 0.45), 0.6);
    }
  }
}
// mudanças de cena
for (const t of [23, 29, 35.5, 41, 46.5, 51.5]) { whoosh(t - 0.7, 0.9, 0.09, 1); boom(t, 0.12); }
// fim: resolve e respira
whoosh(54.4, 1.0, 0.12, 1);
boom(55.2, 0.35);
pad(55.2, 3.2, [41, 53, 57, 60, 64], 0.06, 1500);
pad(58.4, 3.2, [48, 55, 59, 62, 64], 0.06, 1700);
bell(58.9, 84, 0.08);
bell(59.0, 79, 0.05);
drone(55.2, 6.8, 36, 0.04);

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
