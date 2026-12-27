import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../brand/tokens.css';
import './themes.css';
import './styles.css';
import './systems.css';
import './kit.css';
import { App } from './App.tsx';
import './refine.css'; // por último: por cima dos estilos de cada página
import './work.css';
import { WorkspaceDialog } from './overlays/WorkspaceLink.tsx';
import { connect } from './store.ts';
import { isQuick } from './bridge.ts';

connect();
if (isQuick) document.documentElement.classList.add('is-quick');
else document.body.classList.add('grain');
createRoot(document.getElementById('root')!).render(<StrictMode><App />{!isQuick && <WorkspaceDialog />}</StrictMode>);
