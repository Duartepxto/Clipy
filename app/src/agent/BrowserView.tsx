import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { isDesktop, isLinkedWorkspace, openPath, pickFiles, workspacePath } from '../bridge.ts';
import { Icon } from '../ui/Icon.tsx';
import './browser.css';

type Tab = { id: string; title: string; url: string; active: boolean };
type Frame = { src: string; width: number; height: number };
type Pointer = { x: number; y: number; click: boolean };
type Control = 'agent' | 'other' | 'waiting' | 'user';
type BrowserUpdate =
  | { type: 'pointer' } & Pointer
  | { type: 'tabs'; tabs: Tab[] }
  | { type: 'url'; url: string }
  | { type: 'frame'; data: string; width: number; height: number }
  | { type: 'control'; control: Control }
  | { type: 'notice' | 'error'; message: string }
  | { type: 'downloads'; path: string }
  | { type: 'clipboard'; text: string };

function addressFor(value: string) {
  if (/^https?:\/\//i.test(value)) return value;
  if (/^[\w-]+(?:\.[\w-]+)+(?:[:/?#][^\s]*)?$/i.test(value) || /^localhost(?::\d+)?(?:[/?#][^\s]*)?$/i.test(value)) {
    return (value.startsWith('localhost') ? 'http://' : 'https://') + value;
  }
  return 'https://www.google.com/search?q=' + encodeURIComponent(value);
}

export function BrowserView({ agentId, agentName }: { agentId: string; agentName: string }) {
  const socket = useRef<WebSocket | null>(null);
  const addressField = useRef<HTMLInputElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const [address, setAddress] = useState('');
  const [currentUrl, setCurrentUrl] = useState('');
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [frame, setFrame] = useState<Frame>();
  const [control, setControl] = useState<Control>('agent');
  const [notice, setNotice] = useState('');
  const [disconnected, setDisconnected] = useState(false);
  const [pointer, setPointer] = useState<(Pointer & { seq: number })>();
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);

  function send(type: string, fields?: object) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify({ type, ...fields }));
  }

  useEffect(() => {
    const url = new URL(workspacePath('/ws/browser/' + encodeURIComponent(agentId)), window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const connection = new WebSocket(url);
    socket.current = connection;
    setFrame(undefined);
    setTabs([]);
    setPointer(undefined);
    setAddress('');
    setCurrentUrl('');
    setControl('agent');
    setNotice('');
    setDisconnected(false);
    const pane = viewport.current!;
    let resizeTimer: number | undefined;
    let lastSize = '';
    function reportSize() {
      if (!pane.clientWidth || !pane.clientHeight || connection.readyState !== WebSocket.OPEN) return;
      const width = Math.min(4096, Math.max(200, pane.clientWidth));
      const height = Math.min(2400, Math.max(160, pane.clientHeight));
      const size = width + 'x' + height;
      if (lastSize === size) return;
      lastSize = size;
      connection.send(JSON.stringify({ type: 'viewport', width, height }));
    }
    const resize = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(reportSize, 120);
    });
    resize.observe(pane);
    connection.onopen = reportSize;
    function updateUrl(url: string) {
      const display = url === 'about:blank' ? '' : url;
      setCurrentUrl(display);
      if (document.activeElement !== addressField.current) setAddress(display);
    }
    connection.onmessage = ({ data }) => {
      const message = JSON.parse(data) as BrowserUpdate;
      switch (message.type) {
        case 'tabs': {
          setTabs(message.tabs);
          const active = message.tabs.find((tab) => tab.active);
          if (active) updateUrl(active.url);
          break;
        }
        case 'url': updateUrl(message.url); break;
        case 'frame': {
          const format = message.data.startsWith('/9j/') ? 'jpeg' : 'png';
          setFrame({ src: 'data:image/' + format + ';base64,' + message.data, width: message.width, height: message.height });
          break;
        }
        case 'control':
          setControl(message.control);
          if (message.control !== 'agent') setPointer(undefined);
          break;
        case 'pointer': setPointer((p) => ({ ...message, seq: (p?.seq ?? 0) + 1 })); break;
        case 'notice': case 'error': setNotice(message.message); break;
        case 'downloads': openPath(message.path); break;
        case 'clipboard':
          if (message.text) void navigator.clipboard?.writeText(message.text).catch(() => setNotice('Could not copy the page selection.'));
          break;
      }
    };
    connection.onclose = () => setDisconnected(true);
    return () => {
      resize.disconnect();
      window.clearTimeout(resizeTimer);
      connection.onopen = null;
      connection.onmessage = null;
      connection.onclose = null;
      connection.close();
      socket.current = null;
    };
  }, [agentId, attempt]);

  const interactive = control === 'user' && !disconnected;
  const ready = !!frame && !disconnected;
  const blank = ready && tabs.some((tab) => tab.active && tab.url === 'about:blank') && !currentUrl;

  function mouse(event: MouseEvent<HTMLImageElement> | WheelEvent, eventType: string) {
    if (!interactive || !frame || !picture.current) return;
    const rect = picture.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) * frame.width / rect.width;
    const y = (event.clientY - rect.top) * frame.height / rect.height;
    if (eventType !== 'mouseReleased' && (x < 0 || y < 0 || x >= frame.width || y >= frame.height)) return;
    send('input_mouse', {
      eventType, x: Math.max(0, Math.min(frame.width - 1, x)), y: Math.max(0, Math.min(frame.height - 1, y)),
      viewportWidth: frame.width, viewportHeight: frame.height,
      clickCount: event.detail || 1, buttons: event.buttons,
      button: eventType === 'mouseWheel' || eventType === 'mouseMoved' ? 'none' : ['left', 'middle', 'right'][event.button],
      deltaX: 'deltaX' in event ? event.deltaX : 0, deltaY: 'deltaY' in event ? event.deltaY : 0,
    });
  }

  const frameWidth = frame?.width;
  const frameHeight = frame?.height;
  useEffect(() => {
    const image = picture.current;
    if (!image || !interactive || !frameWidth || !frameHeight) return;
    function scroll(event: WheelEvent) { event.preventDefault(); mouse(event, 'mouseWheel'); }
    image.addEventListener('wheel', scroll, { passive: false });
    return () => image.removeEventListener('wheel', scroll);
  }, [interactive, frameWidth, frameHeight]);

  const ownsControl = control === 'user' || control === 'waiting';
  const controlLabel = disconnected ? 'Disconnected' : !ready ? 'Opening browser…'
    : control === 'user' ? 'You have control' : control === 'waiting' ? 'Finishing current action…'
    : control === 'other' ? 'In use on another device' : 'Agent has control';

  return (
    <div className={'agent-browser-view' + (expanded ? ' is-expanded' : '')}
      onKeyDownCapture={(event) => {
        if (event.key === 'Escape' && expanded) {
          event.preventDefault();
          event.stopPropagation();
          setExpanded(false);
        } else if (interactive && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
          event.preventDefault();
          event.stopPropagation();
          addressField.current?.select();
        }
      }}>
      <div className="agent-browser-tabs">
        <div className="agent-browser-tablist" aria-label="Browser tabs">
          {tabs.map((tab) => {
            const label = tab.title || (tab.url && tab.url !== 'about:blank' ? tab.url : 'New tab');
            return <div key={tab.id} className={'agent-browser-tab' + (tab.active ? ' is-current' : '')}>
              <button type="button" title={label} aria-current={tab.active ? 'page' : undefined} disabled={!interactive}
                onClick={() => send('select-tab', { id: tab.id })}><Icon name="globe" size={13} /><span>{label}</span></button>
              <button type="button" className="agent-browser-icon" title="Close tab" aria-label={'Close ' + label} disabled={!interactive || tabs.length < 2}
                onClick={() => send('close-tab', { id: tab.id })}><Icon name="x" size={12} /></button>
            </div>;
          })}
        </div>
        <button type="button" className="agent-browser-icon" title="Open new tab" aria-label="Open new tab" disabled={!interactive} onClick={() => send('new-tab')}><Icon name="plus" size={15} /></button>
        <span className="grow" />
        <button type="button" className="agent-browser-icon" title={expanded ? 'Exit expanded view' : 'Expand browser'} aria-label={expanded ? 'Exit expanded view' : 'Expand browser'}
          aria-pressed={expanded} onClick={() => setExpanded(!expanded)}><Icon name={expanded ? 'x' : 'fit'} size={15} /></button>
      </div>
      <form className="agent-browser-toolbar" onSubmit={(event) => {
        event.preventDefault();
        const value = address.trim();
        if (value) send('navigate', { url: addressFor(value) });
        addressField.current?.blur();
      }}>
        <button type="button" className="agent-browser-icon" title="Back" aria-label="Back" disabled={!interactive} onClick={() => send('back')}><Icon name="back" size={16} /></button>
        <button type="button" className="agent-browser-icon" title="Forward" aria-label="Forward" disabled={!interactive} onClick={() => send('forward')}><Icon name="chevron" size={16} /></button>
        <button type="button" className="agent-browser-icon" title="Reload" aria-label="Reload" disabled={!interactive} onClick={() => send('reload')}><Icon name="retry" size={16} /></button>
        <label className="agent-browser-address">
          <Icon name="globe" size={15} />
          <input ref={addressField} aria-label="Address or search" placeholder="Search or enter an address" disabled={!interactive} value={address}
            autoCapitalize="none" spellCheck={false} autoComplete="off"
            onFocus={(event) => event.currentTarget.select()} onBlur={() => setAddress(currentUrl)} onChange={(event) => setAddress(event.target.value)} />
        </label>
        {isDesktop && !isLinkedWorkspace && <>
          <button type="button" className="agent-browser-icon" title="Upload files to this page" aria-label="Upload files to this page" disabled={!interactive}
            onClick={() => void pickFiles().then((files) => { if (files.length) send('upload', { files }); }).catch(() => setNotice('Could not open the file picker.'))}><Icon name="attach" size={16} /></button>
          <button type="button" className="agent-browser-icon" title="Open downloads folder" aria-label="Open downloads folder" disabled={!interactive}
            onClick={() => send('downloads')}><Icon name="download" size={16} /></button>
        </>}
      </form>
      <div className="agent-browser-viewport" ref={viewport}>
        {frame && <div className="agent-browser-page" style={{ ['--page-ratio' as string]: frame.width / frame.height }}>
          <img ref={picture} src={frame.src} alt="Live web page" draggable={false} tabIndex={interactive ? 0 : -1}
          onMouseDown={(event) => { if (interactive) event.currentTarget.focus(); mouse(event, 'mousePressed'); }}
          onMouseUp={(event) => mouse(event, 'mouseReleased')}
          onMouseMove={(event) => mouse(event, 'mouseMoved')}
          onContextMenu={(event) => event.preventDefault()}
          onPaste={(event) => {
            if (!interactive) return;
            event.preventDefault();
            const text = event.clipboardData.getData('text/plain');
            if (text) send('input_keyboard', { eventType: 'char', text: text.slice(0, 4096) });
          }}
          onKeyDown={(event) => {
            if (!interactive) return;
            event.stopPropagation();
            const controlKey = event.ctrlKey || event.metaKey;
            if (controlKey && event.key.toLowerCase() === 'v') return;
            event.preventDefault();
            if (controlKey && event.key.toLowerCase() === 'c') {
              send('copy');
            } else if (event.key.length === 1 && !controlKey && !event.altKey) {
              send('input_keyboard', { eventType: 'char', text: event.key });
            } else {
              send('input_keyboard', { eventType: 'keyDown', key: event.key, control: controlKey, shift: event.shiftKey });
            }
          }} />
          {ready && control === 'agent' && pointer && <div className="agent-browser-pointer-space" aria-hidden="true">
            <div className="agent-browser-pointer" style={{ left: `${pointer.x * 100}%`, top: `${pointer.y * 100}%` }}>
              <span key={pointer.seq} className={pointer.click ? 'is-click' : undefined}>
                <svg width="19" height="21" viewBox="0 0 19 21"><path d="M2 1l14 10-6 1-3 6z" /></svg>
                <small>{agentName}</small>
              </span>
            </div>
          </div>}
        </div>}
        {blank && <div className="agent-browser-empty is-blank">
          <img src="./logo-mark.svg" alt="" />
          <span>{interactive ? 'Search or enter an address' : 'New tab'}</span>
        </div>}
        {(!frame || disconnected) && <div className="agent-browser-empty" role="status">
          <img src="./logo-mark.svg" alt="" />
          <span>{disconnected ? notice || 'Browser disconnected' : 'Opening the agent’s browser…'}</span>
          {disconnected && <button type="button" className="btn sm" onClick={() => setAttempt((n) => n + 1)}>Reconnect</button>}
        </div>}
      </div>
      <footer className="agent-browser-footer">
        <span className="agent-browser-owner" data-control={control} role="status"><i />{controlLabel}</span>
        {notice && !disconnected && <div className="agent-browser-notice" role="status">{notice}
          <button type="button" className="agent-browser-icon" title="Dismiss" aria-label="Dismiss" onClick={() => setNotice('')}><Icon name="x" size={12} /></button>
        </div>}
        <button type="button" className={ownsControl ? 'btn sm' : 'btn sm ghost'} disabled={!ready || control === 'other'}
          onClick={() => { setNotice(''); send(ownsControl ? 'return-control' : 'take-control'); }}>
          {ownsControl ? 'Return control' : 'Take control'}
        </button>
      </footer>
    </div>
  );
}
