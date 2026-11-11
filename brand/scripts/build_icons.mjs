// O branding todo a partir de um só desenho: o clipe em arame (o da abertura da app),
// metálico, com dois olhos, inclinado como na marca. Gera os SVG mestres e todos os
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
const CLIP = 'M -10 130 L -10 0 A 10 10 0 0 1 10 0 L 10 175 A 23 23 0 0 1 -36 175 L -36 0 A 36 36 0 0 1 36 0 L 36 120';
const AMBER = '#ffb04d';

/** O clipe metálico com olhos, centrado em (0,0), altura ~ h. */
function clip({ h, eyes = true, flat = false, color = null, look = 0.35 }) {
  const s = h / 250, sw = 13;
  const body = color
    ? `<path d="${CLIP}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path d="${CLIP}" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="${sw + 6}" stroke-linecap="round" stroke-linejoin="round" transform="translate(3 6)" filter="url(#soft)"/>
       <path d="${CLIP}" fill="none" stroke="url(#metal)" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>
       ${flat ? '' : `<path d="${CLIP}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" transform="translate(-2.6 -1.6)"/>`}`;
  const eye = (x) => `<ellipse cx="${x}" cy="12" rx="6.2" ry="8.6" fill="${color ? color : '#fffaf0'}"/>${color ? '' : `<circle cx="${x + look * 4}" cy="${12 + 1.6}" r="3.6" fill="#16130e"/><circle cx="${x + look * 4 + 1.3}" cy="${12 - 0.6}" r="1.1" fill="#fff"/>`}`;
  return `<g transform="rotate(-12) scale(${s}) translate(0 -81)">${body}${eyes ? eye(-23) + eye(23) : ''}</g>`;
}

const DEFS = `<defs>
  <linearGradient id="metal" x1="-40" y1="0" x2="40" y2="0" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#8f8a80"/><stop offset=".38" stop-color="#f7f2e8"/><stop offset=".55" stop-color="#d9d3c6"/><stop offset="1" stop-color="#7c776d"/>
  </linearGradient>
  <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#26221b"/><stop offset="1" stop-color="#0c0b09"/></linearGradient>
  <radialGradient id="glow" cx="50%" cy="56%" r="55%"><stop offset="0" stop-color="${AMBER}" stop-opacity=".30"/><stop offset=".55" stop-color="${AMBER}" stop-opacity=".06"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></radialGradient>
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
  <rect x="${i}" y="${i}" width="${w}" height="${w}" rx="${r}" fill="url(#sheen)"/>
  <rect x="${i + 1}" y="${i + 1}" width="${w - 2}" height="${w - 2}" rx="${r}" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="${S / 256}"/>
  <g transform="translate(${S / 2} ${S / 2 + w * 0.02})">${clip({ h: w * 0.72, eyes, flat })}</g>
</svg>`;
}

/** Ícones pequenos (16–32 px): o clipe mais grosso, sem brilhos, a ocupar o quadrado. */
function smallIcon(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">${DEFS}
  <rect width="64" height="64" rx="14" fill="url(#bg)"/><rect width="64" height="64" rx="14" fill="url(#glow)"/>
  <g transform="translate(32 33.5) rotate(-12) scale(.22) translate(0 -81)"><path d="${CLIP}" fill="none" stroke="#f1e7d0" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/></g>
</svg>`;
}

/** Bandeja / barra: só o clipe, transparente. tint=null → preto (template do macOS). */
function trayIcon(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <g transform="translate(16 16.6) rotate(-12) scale(.112) translate(0 -81)"><path d="${CLIP}" fill="none" stroke="${color}" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/></g>
</svg>`;
}

/** Android: só a figura (o fundo vem do ícone adaptativo). */
function maskable(size = 512) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${DEFS}
  <rect width="${size}" height="${size}" fill="url(#bg)"/><rect width="${size}" height="${size}" fill="url(#glow)"/>
  <g transform="translate(${size / 2} ${size / 2 + size * 0.01})">${clip({ h: size * 0.5 })}</g>
</svg>`;
}

/** Imagem lateral do instalador do Windows (164×314). */
function installerSide() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 164 314" width="164" height="314">${DEFS}
  <rect width="164" height="314" fill="url(#bg)"/><rect width="164" height="314" fill="url(#glow)"/>
  <g transform="translate(82 128)">${clip({ h: 150 })}</g>
  <text x="82" y="258" text-anchor="middle" font-family="Geist, Segoe UI, sans-serif" font-weight="700" font-size="24" fill="#f1ebdf" letter-spacing="-.5">clipy</text>
  <text x="82" y="280" text-anchor="middle" font-family="Geist Mono, Consolas, monospace" font-size="8.5" fill="#a39b8b" letter-spacing="1.2">AGENTS THAT STICK</text>
</svg>`;
}

const svgFiles = {
  'icons/clipy-icon.svg': appIcon({}),
  'icons/clipy-icon-mac.svg': appIcon({ inset: 100 / 1024, radius: 0.2237 }),
  'icons/favicon.svg': smallIcon(64),
  'icons/clipy-maskable.svg': maskable(512),
  'icons/tray.svg': trayIcon('#f1e7d0'),
  'icons/tray-template.svg': trayIcon('#000'),
  'icons/installer-side.svg': installerSide(),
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
const icon = (size) => (size <= 32 ? render(smallIcon(size), size) : render(svgFiles['icons/clipy-icon.svg'], size));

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
const side = join(desk, 'installer-side.png');
writeFileSync(side, render(svgFiles['icons/installer-side.svg'], 164));
try {
  const ff = createRequire(join(repo, 'package.json'))('ffmpeg-static');
  execFileSync(ff, ['-y', '-loglevel', 'error', '-i', side, '-pix_fmt', 'bgr24', join(desk, 'installerSidebar.bmp')]);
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
