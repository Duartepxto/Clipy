import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../brand/tokens.css';
import './themes.css';
import './styles.css';
import './systems.css';
import './kit.css';
import { App } from './App.tsx';
import { WorkspaceDialog } from './overlays/WorkspaceLink.tsx';
import { connect } from './store.ts';

connect();
document.body.classList.add('grain');
createRoot(document.getElementById('root')!).render(<StrictMode><App /><WorkspaceDialog /></StrictMode>);
