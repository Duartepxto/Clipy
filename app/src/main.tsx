import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../brand/tokens.css';
import './styles.css';
import './systems.css';
import { App } from './App.tsx';
import { connect } from './store.ts';

connect();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
