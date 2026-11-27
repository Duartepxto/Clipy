// O branding todo a partir de um só desenho: o clipe feito de partículas (como as personagens),
// pontos metálicos ao longo do arame, com dois olhos, inclinado como na marca. Gera os SVG mestres e todos os
// ícones: app (Windows .ico, macOS), barra/bandeja, favicons, PWA, iPhone, Android
// e a imagem lateral do instalador.
//   pnpm --filter @clipy/brand build:icons
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import pngToIco from 'png-to-ico';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..');
const out = join(root, 'icons', 'png');
mkdirSync(out, { recursive: true });

// o clipe (unidades do desenho original: ~ -43..43 x -43..205)
const CLIP = 'M -27 190 L -27 0 A 27 27 0 0 1 27 0 L 27 250 A 34.5 34.5 0 0 1 -42 250 L -42 0 A 42 42 0 0 1 42 0 L 42 165';
const AMBER = '#ffb04d';

/** O arame do clipe, amostrado: pontos com a direção (para pôr as linhas de partículas de lado). */
function wirePoints(step) {
  const P = Math.PI, segs = [
    ['l', [-27, 190], [-27, 0]], ['a', [0, 0], 27, P, 2 * P], ['l', [27, 0], [27, 250]], ['a', [-7.5, 250], 34.5, 0, P],
    ['l', [-42, 250], [-42, 0]], ['a', [0, 0], 42, P, 2 * P], ['l', [42, 0], [42, 165]],
  ];
  const out = [];
  for (const g of segs) {
    const len = g[0] === 'l' ? Math.hypot(g[2][0] - g[1][0], g[2][1] - g[1][1]) : Math.abs(g[4] - g[3]) * g[2];
    const n = Math.max(2, Math.round(len / step));
    for (let i = 0; i < n; i++) {
      const u = i / n;
      if (g[0] === 'l') { const dx = g[2][0] - g[1][0], dy = g[2][1] - g[1][1], l = Math.hypot(dx, dy); out.push([g[1][0] + dx * u, g[1][1] + dy * u, -dy / l, dx / l]); }
      else { const a = g[3] + (g[4] - g[3]) * u; out.push([g[1][0] + Math.cos(a) * g[2], g[1][1] + Math.sin(a) * g[2], Math.cos(a), Math.sin(a)]); }
    }
  }
  out.push([42, 165, -1, 0]);
  return out;
}
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

/** O clipe feito de partículas: três filas de pontos ao longo do arame, maiores no meio e na luz. */
function dots(fill) {
  let d = '';
  wirePoints(3.9).forEach(([x, y, nx, ny], i) => {
    for (const [k, off] of [[0, -4.4], [1, 0], [2, 4.4]]) {
      const j = (hash(i * 3 + k) - 0.5) * 1.1;
      const px = x + nx * (off + j), py = y + ny * (off + j);
      const light = 0.5 + 0.5 * Math.cos(((px + 8) / 44) * Math.PI); // mais luz um pouco à esquerda do centro
      const r = (k === 1 ? 2.25 : 1.75) * (0.82 + 0.3 * light) * (0.9 + hash(i * 7 + k) * 0.2);
      d += `<circle cx="${px.toFixed(2)}" cy="${py.toFixed(2)}" r="${r.toFixed(2)}"/>`;
    }
  });
  return `<g fill="${fill}">${d}</g>`;
}

/** O clipe de partículas com olhos, centrado em (0,0), altura ~ h. */
function clip({ h, eyes = true, color = null, look = 0.35 }) {
  const s = h / 338;
  const body = color ? dots(color) : `<g filter="url(#soft)" opacity=".5" transform="translate(3 6)">${dots('#000')}</g>${dots('url(#gold)')}`;
  const eye = (x) => `<ellipse cx="${x}" cy="36" rx="7.2" ry="9.8" fill="${color ? color : '#fffaf0'}"/>${color ? '' : `<circle cx="${x + look * 4}" cy="37.6" r="3.6" fill="#16130e"/><circle cx="${x + look * 4 + 1.3}" cy="35.4" r="1.1" fill="#fff"/>`}`;
  return `<g transform="rotate(-12) scale(${s}) translate(0 -121.25)">${body}${eyes ? eye(-9.6) + eye(9.6) : ''}</g>`;
}

const DEFS = `<defs>
  <linearGradient id="metal" x1="-40" y1="0" x2="40" y2="0" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#8f8a80"/><stop offset=".38" stop-color="#f7f2e8"/><stop offset=".55" stop-color="#d9d3c6"/><stop offset="1" stop-color="#7c776d"/>
  </linearGradient>
  <linearGradient id="gold" x1="-40" y1="-40" x2="40" y2="200" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffe2c2"/><stop offset=".35" stop-color="#e6a56a"/><stop offset=".7" stop-color="#b8743f"/><stop offset="1" stop-color="#7c4a27"/>
  </linearGradient>
  <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#171410"/><stop offset="1" stop-color="#0b0a08"/></linearGradient>
  <radialGradient id="glow" cx="50%" cy="56%" r="55%"><stop offset="0" stop-color="${AMBER}" stop-opacity=".22"/><stop offset=".55" stop-color="${AMBER}" stop-opacity=".05"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></radialGradient>
  <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset=".3" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter>
</defs>`;

/** Ícone quadrado: fundo escuro quente com luz âmbar e o clipe. */
function appIcon({ size = 1024, inset = 0, radius = 0.225, eyes = true, flat = false }) {
  const S = size, i = inset * S, w = S - 2 * i, r = w * radius;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">${DEFS}
  ${inset ? `<rect x="${i}" y="${i + S * 0.012}" width="${w}" height="${w}" rx="${r}" fill="#000" opacity=".35" filter="url(#soft)"/>` : ''}
  <rect x="${i}" y="${i}" width="${w}" height="${w}" rx="${r}" fill="url(#bg)"/>
  <rect x="${i}" y="${i}" width="${w}" height="${w}" rx="${r}" fill="url(#glow)"/>
    <rect x="${i + 1}" y="${i + 1}" width="${w - 2}" height="${w - 2}" rx="${r}" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="${S / 256}"/>
  <g transform="translate(${S / 2} ${S / 2 + w * 0.02})">${clip({ h: w * 0.72, eyes })}</g>
</svg>`;
}

/** Ícones pequenos (16–32 px): o clipe mais grosso, sem brilhos, a ocupar o quadrado. */
function smallIcon(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">${DEFS}
  <rect width="64" height="64" rx="14" fill="url(#bg)"/><rect width="64" height="64" rx="14" fill="url(#glow)"/>
  <g transform="translate(32 33.5) rotate(-12) scale(.154) translate(0 -121.25)"><path d="${CLIP}" fill="none" stroke="#e3a46a" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/></g>
</svg>`;
}

/** Bandeja / barra: só o clipe, transparente. tint=null → preto (template do macOS). */
function trayIcon(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <g transform="translate(16 16.6) rotate(-12) scale(.071) translate(0 -121.25)"><path d="${CLIP}" fill="none" stroke="${color}" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/></g>
</svg>`;
}

/** Android: só a figura (o fundo vem do ícone adaptativo). */
function maskable(size = 512) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${DEFS}
  <rect width="${size}" height="${size}" fill="url(#bg)"/><rect width="${size}" height="${size}" fill="url(#glow)"/>
  <g transform="translate(${size / 2} ${size / 2 + size * 0.01})">${clip({ h: size * 0.5 })}</g>
</svg>`;
}

/** Imagem lateral do instalador do Windows (164×314): o mesmo fundo das páginas (0B0A08), com a luz por cima do Clipy. */
const SPOT = `<linearGradient id="spot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe2b0" stop-opacity=".16"/><stop offset="1" stop-color="#ffe2b0" stop-opacity="0"/></linearGradient>
  <radialGradient id="pool" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${AMBER}" stop-opacity=".28"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></radialGradient>`;
function installerSide() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 164 314" width="164" height="314">${DEFS}<defs>${SPOT}</defs>
  <rect width="164" height="314" fill="#0B0A08"/>
  <path d="M70 0 H94 L150 214 H14 Z" fill="url(#spot)"/>
  <ellipse cx="82" cy="206" rx="54" ry="8" fill="url(#pool)"/>
  <g transform="translate(82 120)">${clip({ h: 150 })}</g>
  <text x="82" y="256" text-anchor="middle" font-family="Segoe UI, Geist, sans-serif" font-weight="700" font-size="26" fill="#f3ebdd" letter-spacing="-.8">clipy</text>
  <text x="82" y="276" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="11" fill="#d29a63">agents that stick with you</text>
</svg>`;
}
/** Cabeçalho das páginas do meio do instalador (150×57). */
function installerHeader() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 57" width="150" height="57">${DEFS}
  <rect width="150" height="57" fill="#0b0a08"/>
  <g transform="translate(128 29) scale(.62)">${clip({ h: 70 })}</g>
</svg>`;
}
/** Fundo da janela do .dmg (540×380): arrasta o Clipy para Aplicações. */
function dmgBackground() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 380" width="540" height="380">${DEFS}<defs>${SPOT}</defs>
  <rect width="540" height="380" fill="#0B0A08"/>
  <path d="M250 0 H290 L420 300 H120 Z" fill="url(#spot)" opacity=".7"/>
  <text x="270" y="58" text-anchor="middle" font-family="Segoe UI, Helvetica, sans-serif" font-weight="700" font-size="22" fill="#f3ebdd" letter-spacing="-.5">Drag Clipy to Applications</text>
  <text x="270" y="82" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="14" fill="#d29a63">and open it from there</text>
  <path d="M232 205 H300" stroke="#d29a63" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="2 8"/>
  <path d="M296 197 L308 205 L296 213" fill="none" stroke="#d29a63" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="270" y="350" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="12" fill="#847b6e">duartepxto.github.io/clipy-site</text>
</svg>`;
}

const svgFiles = {
  'icons/clipy-icon.svg': appIcon({}),
  'icons/clipy-icon-mac.svg': appIcon({ inset: 100 / 1024, radius: 0.2237 }),
  'icons/favicon.svg': smallIcon(64),
  'icons/clipy-maskable.svg': maskable(512),
  'icons/tray.svg': trayIcon('#e3a46a'),
  'icons/tray-template.svg': trayIcon('#000'),
  'icons/installer-side.svg': installerSide(),
  'icons/installer-header.svg': installerHeader(),
  'icons/dmg-background.svg': dmgBackground(),
};
for (const [f, s] of Object.entries(svgFiles)) writeFileSync(join(root, f), s);

// o logótipo: o clipe metálico e a palavra "clipy" da marca (claro e escuro)
const word = readFileSync(join(root, 'logo', 'clipy-wordmark.svg'), 'utf8');
const wordPath = word.slice(word.indexOf('<path'), word.lastIndexOf('</svg>'));
const lockup = (ink) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 220" width="500" height="220" role="img" aria-label="Clipy"><title>Clipy</title>${DEFS}
  <g transform="translate(78 112)">${clip({ h: 188 })}</g>
  <g transform="translate(150 6) scale(1.62)">${ink ? wordPath.replace('#f2ede3', '#16130e') : wordPath}</g>
</svg>`;
svgFiles['logo/clipy-lockup.svg'] = lockup(false);
svgFiles['logo/clipy-lockup-ink.svg'] = lockup(true);
for (const f of ['logo/clipy-lockup.svg', 'logo/clipy-lockup-ink.svg']) writeFileSync(join(root, f), svgFiles[f]);

const render = (svg, size) => new Resvg(svg, { fitTo: { mode: 'width', value: size }, font: { loadSystemFonts: true, fontDirs: [join(root, 'fonts')], defaultFontFamily: 'Geist' } }).render().asPng();
const icon = (size) => (size <= 64 ? render(smallIcon(size), size) : render(svgFiles['icons/clipy-icon.svg'], size));

const written = {};
for (const size of [16, 20, 24, 32, 40, 48, 64, 96, 128, 180, 192, 256, 512, 1024]) {
  written[size] = join(out, `clipy-${size}.png`);
  writeFileSync(written[size], icon(size));
}
writeFileSync(join(out, 'clipy-mac-1024.png'), render(svgFiles['icons/clipy-icon-mac.svg'], 1024));
writeFileSync(join(out, 'clipy-maskable-512.png'), render(svgFiles['icons/clipy-maskable.svg'], 512));
const ico = await pngToIco([16, 20, 24, 32, 40, 48, 64, 128, 256].map((s) => written[s]));
writeFileSync(join(root, 'icons', 'clipy.ico'), ico);

// app de desktop: ícone do executável, atalhos e instalador
const desk = join(repo, 'desktop', 'build');
mkdirSync(desk, { recursive: true });
writeFileSync(join(desk, 'icon.ico'), ico);
writeFileSync(join(desk, 'icon.png'), icon(1024));
writeFileSync(join(desk, 'icon-mac.png'), render(svgFiles['icons/clipy-icon-mac.svg'], 1024));
writeFileSync(join(desk, 'background.png'), render(svgFiles['icons/dmg-background.svg'], 540));
writeFileSync(join(desk, 'background@2x.png'), render(svgFiles['icons/dmg-background.svg'], 1080));
const side = join(desk, 'installer-side.png');
writeFileSync(side, render(svgFiles['icons/installer-side.svg'], 164));
try {
  const ff = createRequire(join(repo, 'package.json'))('ffmpeg-static');
  execFileSync(ff, ['-y', '-loglevel', 'error', '-i', side, '-pix_fmt', 'bgr24', join(desk, 'installerSidebar.bmp')]);
  const head = join(desk, 'installer-header.png');
  writeFileSync(head, render(svgFiles['icons/installer-header.svg'], 150));
  execFileSync(ff, ['-y', '-loglevel', 'error', '-i', head, '-pix_fmt', 'bgr24', join(desk, 'installerHeader.bmp')]);
} catch (e) { console.warn('sem ffmpeg: installerSidebar.bmp não gerado', e.message); }

// o que a app instalada usa em tempo de execução (janela, bandeja): vai dentro do pacote
const assets = join(repo, 'desktop', 'assets');
mkdirSync(assets, { recursive: true });
writeFileSync(join(assets, 'icon.png'), icon(256));
writeFileSync(join(assets, 'icon.ico'), ico);
writeFileSync(join(assets, 'tray.png'), icon(16));
writeFileSync(join(assets, 'tray@2x.png'), icon(32));
writeFileSync(join(assets, 'trayTemplate.png'), render(svgFiles['icons/tray-template.svg'], 16));
writeFileSync(join(assets, 'trayTemplate@2x.png'), render(svgFiles['icons/tray-template.svg'], 32));

// app, telemóvel (PWA e iPhone), site
const fav = svgFiles['icons/favicon.svg'];
for (const d of ['app/public', 'phone/public', 'site/public']) writeFileSync(join(repo, d, 'favicon.svg'), fav);
writeFileSync(join(repo, 'phone/public/clipy-180.png'), icon(180));
writeFileSync(join(repo, 'phone/public/clipy-192.png'), icon(192));
writeFileSync(join(repo, 'phone/public/clipy-512.png'), icon(512));
writeFileSync(join(repo, 'phone/public/clipy-maskable-512.png'), render(svgFiles['icons/clipy-maskable.svg'], 512));
writeFileSync(join(repo, 'site/public/apple-touch-icon.png'), icon(180));
writeFileSync(join(repo, 'site/public/icon-512.png'), icon(512));
writeFileSync(join(root, 'logo', 'clipy-lockup@2x.png'), render(svgFiles['logo/clipy-lockup.svg'], 1000));
writeFileSync(join(root, 'logo', 'clipy-lockup-ink@2x.png'), render(svgFiles['logo/clipy-lockup-ink.svg'], 1000));
console.log('ícones prontos');

// Android: a frente do ícone adaptativo (o fundo é a cor "night"); o tema monocromático usa o vetor
{
  const fg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 432" width="432" height="432">${DEFS}<g transform="translate(216 220)">${clip({ h: 232 })}</g></svg>`;
  const dir = join(repo, 'android', 'app', 'src', 'main', 'res', 'drawable-nodpi');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'ic_launcher_fg.png'), render(fg, 432));
}

// o símbolo sozinho, sem fundo (para a barra da app, as definições e o site)
{
  const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-70 -150 140 300" width="140" height="300" role="img" aria-label="Clipy"><title>Clipy</title>${DEFS}${clip({ h: 250 })}</svg>`;
  writeFileSync(join(root, 'logo', 'clipy-mark.svg'), mark);
  for (const d of ['app/public', 'phone/public', 'site/public']) writeFileSync(join(repo, d, 'logo-mark.svg'), mark);
}

