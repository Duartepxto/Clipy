import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../brand/tokens.css';
import '../../app/src/themes.css';
import './styles.css';
import './glass.css';
import { App } from './App.tsx';
import { connect, desktopWorkspace } from './store.ts';

connect();
if (desktopWorkspace) document.documentElement.dataset.workspace = 'desktop';
document.body.classList.add('grain');
// com o teclado aberto o ecrã visível encolhe: a app acompanha para o compositor ficar sempre à vista
const vv = window.visualViewport;
const fit = () => { document.documentElement.style.setProperty('--vvh', `${Math.round(vv?.height ?? window.innerHeight)}px`); if (vv && vv.offsetTop) window.scrollTo(0, 0); };
vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit); fit();
// na app Android a página desenha por baixo da barra de estado: o shell diz a altura dela
const android = (window as unknown as { ClipyAndroid?: { insetTop?: () => number } }).ClipyAndroid;
const sat = android?.insetTop?.();
if (sat) document.documentElement.style.setProperty('--sat', `${sat}px`);
// a app guarda o essencial para abrir sem rede (a ligação ao computador é que traz os dados)
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('./sw.js').catch(() => undefined);
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
