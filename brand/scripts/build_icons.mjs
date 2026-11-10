// Renderiza os ícones PNG/ICO a partir dos SVG gerados por build_logo.py.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import pngToIco from 'png-to-ico';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'icons', 'png');
mkdirSync(out, { recursive: true });

const render = (svgFile, size) =>
  new Resvg(readFileSync(join(root, svgFile)), { fitTo: { mode: 'width', value: size }, font: { loadSystemFonts: false, fontDirs: [join(root, 'fonts')], defaultFontFamily: 'Geist Mono' } }).render().asPng();

const written = {};
for (const size of [16, 32, 48, 64, 128, 180, 192, 256, 512, 1024]) {
  // abaixo de 48 px o favicon sem olhos lê-se melhor
  const png = render(size < 48 ? 'icons/favicon.svg' : 'icons/clipy-icon.svg', size);
  const file = join(out, `clipy-${size}.png`);
  writeFileSync(file, png);
  written[size] = file;
}
writeFileSync(join(root, 'icons', 'clipy.ico'), await pngToIco([16, 32, 48, 256].map((s) => written[s])));
writeFileSync(join(root, 'logo', 'clipy-lockup@2x.png'), render('logo/clipy-lockup.svg', 1200));
writeFileSync(join(out, 'clipy-mac-1024.png'), render('icons/clipy-icon-mac.svg', 1024));
writeFileSync(join(root, 'logo', 'clipy-construction.png'), render('logo/clipy-construction.svg', 1280));
// ícones da app de desktop
const desk = join(root, '..', 'desktop', 'build');
mkdirSync(desk, { recursive: true });
writeFileSync(join(desk, 'icon.ico'), readFileSync(join(root, 'icons', 'clipy.ico')));
writeFileSync(join(desk, 'icon.png'), render('icons/clipy-icon.svg', 1024));
writeFileSync(join(desk, 'icon-mac.png'), render('icons/clipy-icon-mac.svg', 1024));
console.log('icons ok');
