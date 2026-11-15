// Página "Clipy para Android": descarregar a APK e ligar ao computador.
import '../../brand/tokens.css';
import '../../app/src/themes.css';
import './style.css';
import './android.css';
import { mountAgent } from '../../brand/mascot/clipy-particles.js';

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// a marca: o mesmo clipe em arame do site
const CLIP = 'M -10 130 L -10 0 A 10 10 0 0 1 10 0 L 10 175 A 23 23 0 0 1 -36 175 L -36 0 A 36 36 0 0 1 36 0 L 36 120';
document.querySelectorAll('[data-clip="mark"]').forEach((e) => {
  e.innerHTML = `<svg viewBox="-55 -55 110 270" aria-hidden="true"><defs><linearGradient id="dlg" x1="-40" y1="0" x2="40" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#8f8a80"/><stop offset=".38" stop-color="#f7f2e8"/><stop offset=".55" stop-color="#d9d3c6"/><stop offset="1" stop-color="#7c776d"/></linearGradient></defs><path d="${CLIP}" fill="none" stroke="url(#dlg)" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
});

// o Clipy vivo dentro do telemóvel desenhado
const face = $<HTMLCanvasElement>('#dl-face');
const agent = mountAgent(face, { shape: 'clip', color: '#f2a640', state: 'idle', size: innerWidth < 640 ? 96 : 120, paused: reduce });
const states = ['idle', 'talk', 'work', 'happy'] as const;
let k = 0;
if (!reduce) setInterval(() => { k = (k + 1) % states.length; agent.set({ state: states[k] }); }, 3200);
face.addEventListener('click', () => agent.set({ state: 'happy', kick: performance.now() }));

// no telemóvel: o botão chega; no computador: mostra o QR desta página
const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const ios = /iPhone|iPad/i.test(navigator.userAgent);
if (!mobile) $('#dl-qr').hidden = false;
if (ios) {
  $('#dl-meta').textContent = 'No iPhone não há APK: usa o QR "Navegador / iPhone" no computador.';
  $('#dl-apk').classList.remove('primary');
}

// tamanho e versão reais da APK publicada
fetch('../version.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((v: { version?: string; apkBytes?: number } | null) => {
  if (!v || ios) return;
  const mb = v.apkBytes ? `${(v.apkBytes / 1048576).toFixed(1)} MB` : '';
  $('#dl-meta').textContent = ['APK', v.version && `versão ${v.version}`, mb, 'Android 8 ou mais recente'].filter(Boolean).join(' · ');
}).catch(() => {});
