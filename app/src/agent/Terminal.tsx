// Terminal de verdade na pasta do agente. Fica aberto no servidor: fechar o painel não o mata.
import { useEffect, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { workspacePath } from '../bridge.ts';

const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

export default function TerminalView({ agentId }: { agentId: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ text: string; again: boolean } | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    setState(null);
    const term = new Terminal({
      fontFamily: css('--f-mono', 'monospace'), fontSize: 12.5, lineHeight: 1.25, cursorBlink: true, cursorStyle: 'bar', scrollback: 5000,
      theme: { background: css('--c-surface-1', '#121110'), foreground: css('--c-text', '#eee'), cursor: css('--c-mint', '#7cf0c8'), selectionBackground: 'rgba(160,160,160,.3)' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host.current!);
    fit.fit();
    const url = new URL(workspacePath(`/ws/terminal/${encodeURIComponent(agentId)}`), location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(url);
    const say = (m: object) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
    let over = false;
    // o que já lá estava volta a passar: as perguntas antigas dos programas não se respondem outra vez
    let replay = false;
    ws.onopen = () => { say({ t: 'open', cols: term.cols, rows: term.rows }); term.focus(); };
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data) as { t: string; d?: string; fresh?: boolean; message?: string };
      if (m.t === 'data') { if (m.fresh) { term.reset(); replay = true; term.write(m.d || '', () => { replay = false; }); } else term.write(m.d || ''); }
      else if (m.t === 'exit') { over = true; setState({ text: 'The terminal was closed.', again: true }); }
      else if (m.t === 'error') { over = true; setState({ text: m.message || 'The terminal could not start.', again: false }); }
    };
    ws.onclose = () => { if (!over) setState({ text: 'The connection to the terminal was lost.', again: true }); };
    term.onData((d) => { if (!replay) say({ t: 'in', d }); });
    // Ctrl+C copia quando há texto escolhido; sem seleção, pára o comando
    term.attachCustomKeyEventHandler((e) => {
      if (e.type === 'keydown' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && term.hasSelection()) { void navigator.clipboard.writeText(term.getSelection()); term.clearSelection(); return false; }
      return !((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v'); // o browser cola
    });
    const watch = new ResizeObserver(() => { if (!host.current?.clientWidth) return; fit.fit(); say({ t: 'size', cols: term.cols, rows: term.rows }); });
    watch.observe(host.current!);
    return () => { over = true; watch.disconnect(); ws.onclose = null; ws.close(); term.dispose(); };
  }, [agentId, round]);
  return (
    <div className="xt">
      <div className="xt-host" ref={host} />
      {state && <div className="xt-over" role="status"><p>{state.text}</p>{state.again && <button className="btn sm primary" onClick={() => setRound((n) => n + 1)}>Open it again</button>}</div>}
    </div>
  );
}
