import { useEffect, useRef, useState, type MouseEvent, type WheelEvent } from 'react';

export function BrowserView({ agentId }: { agentId: string }) {
  const socket = useRef<WebSocket | null>(null);
  const addressField = useRef<HTMLInputElement>(null);
  const [address, setAddress] = useState('');
  const [frame, setFrame] = useState<{ src: string; width: number; height: number }>();
  const [status, setStatus] = useState('Opening browser…');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const url = new URL('/ws/browser/' + encodeURIComponent(agentId), window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const connection = new WebSocket(url);
    socket.current = connection;
    setFrame(undefined);
    setAddress('');
    setStatus('Opening browser…');
    connection.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.type === 'url' && document.activeElement !== addressField.current) setAddress(message.url === 'about:blank' ? '' : message.url);
      if (message.type === 'frame') {
        const format = message.data.startsWith('/9j/') ? 'jpeg' : 'png';
        setFrame({ src: 'data:image/' + format + ';base64,' + message.data, width: message.width, height: message.height });
        setStatus('');
      }
      if (message.type === 'notice' || message.type === 'error') setStatus(message.message);
    };
    connection.onclose = () => setStatus((previous) => previous && previous !== 'Opening browser…' ? previous : 'Browser disconnected.');
    return () => {
      connection.onmessage = null;
      connection.onclose = null;
      connection.close();
      socket.current = null;
    };
  }, [agentId, attempt]);

  function send(message: object) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message));
  }
  function mouse(event: MouseEvent<HTMLImageElement> | WheelEvent<HTMLImageElement>, eventType: string) {
    if (!frame) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) * frame.width / rect.width;
    const y = (event.clientY - rect.top) * frame.height / rect.height;
    send({ type: 'input_mouse', eventType, x, y, clickCount: event.detail || 1,
      button: eventType === 'mouseWheel' || eventType === 'mouseMoved' ? 'none' : ['left', 'middle', 'right'][event.button],
      deltaX: 'deltaX' in event ? event.deltaX : 0, deltaY: 'deltaY' in event ? event.deltaY : 0 });
  }

  return (
    <div className="agent-browser-view">
      <form className="agent-browser-toolbar" onSubmit={(event) => {
        event.preventDefault();
        const value = address.trim();
        if (value) send({ type: 'navigate', url: /^[a-z]+:\/\//i.test(value) ? value : 'https://' + value });
        addressField.current?.blur();
      }}>
        <button className="btn sm ghost" type="button" aria-label="Go back" onClick={() => send({ type: 'back' })}>←</button>
        <button className="btn sm ghost" type="button" aria-label="Reload" onClick={() => send({ type: 'reload' })}>↻</button>
        <input ref={addressField} aria-label="Browser address" placeholder="Enter an address" value={address} onChange={(event) => setAddress(event.target.value)} />
        <button className="btn sm" type="submit" disabled={!address.trim()}>Go</button>
      </form>
      <div className="agent-browser-viewport">
        {frame && <img src={frame.src} alt="Agent browser. Click to interact." draggable={false} tabIndex={0}
          onMouseDown={(event) => { event.currentTarget.focus(); mouse(event, 'mousePressed'); }}
          onMouseUp={(event) => mouse(event, 'mouseReleased')}
          onMouseMove={(event) => mouse(event, 'mouseMoved')}
          onContextMenu={(event) => event.preventDefault()}
          onWheel={(event) => mouse(event, 'mouseWheel')}
          onKeyDown={(event) => {
            event.preventDefault(); event.stopPropagation();
            if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) send({ type: 'input_keyboard', eventType: 'char', text: event.key });
            else send({ type: 'input_keyboard', eventType: 'keyDown', key: event.key, control: event.ctrlKey || event.metaKey, shift: event.shiftKey });
          }} />}
        {status && <div className="agent-browser-status" role="status">{status}
          {socket.current?.readyState === WebSocket.CLOSED && <button className="btn sm" onClick={() => setAttempt((n) => n + 1)}>Reconnect</button>}
        </div>}
      </div>
    </div>
  );
}
