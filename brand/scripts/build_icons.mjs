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
  new Resvg(readFileSync(join(root, svgFile)), { fitTo: { mode: 'width', value: size } }).render().asPng();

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
console.log('icons ok');
