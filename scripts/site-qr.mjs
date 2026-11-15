// Gera o QR do site que abre a página da app Android (site/public/qr-android.svg).
//   node scripts/site-qr.mjs
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import QRCode from 'qrcode';

const root = resolve(import.meta.dirname, '..');
import { ANDROID_PAGE as url } from '../shared/links.ts';
const svg = await QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#16130e', light: '#f2ede3' } });
writeFileSync(join(root, 'site', 'public', 'qr-android.svg'), svg);
console.log('QR do Android →', url);
