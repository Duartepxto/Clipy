import { useEffect, useRef, useState } from 'react';
import '../../android/app/src/main/assets/intro.js';
import { desktopWorkspace, pair } from './store.ts';

const clean = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const show = (c: string) => (c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c);

export function Pair() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const tried = useRef(false);
  const cv = useRef<HTMLCanvasElement>(null);
  // a mesma intro da app Android: partículas, luz e o clipe a ganhar vida
  useEffect(() => {
    const I = (window as unknown as { ClipyIntro?: { mount: (c: HTMLCanvasElement, o: object) => { stop: () => void } } }).ClipyIntro;
    const it = cv.current && I ? I.mount(cv.current, { frac: 0.32, cy: 0.26 }) : null;
    return () => it?.stop();
  }, []);

  const go = async (c: string) => {
    setBusy(true); setErr(null);
    try { await pair(c); history.replaceState(null, '', location.pathname + location.search); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  // o QR abre esta página com o código no endereço: emparelha logo
  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    const m = /pair=([A-Za-z0-9-]+)/.exec(location.hash);
    if (m) { const c = clean(m[1]); setCode(c); if (c.length === 8) void go(c); }
  }, []);

  return (
    <div className="pair">
      <canvas ref={cv} className="pair-intro" aria-hidden="true" />
      <div className="pair-space" />
      <h1>Hi! I’m <em>Clipy</em>.</h1>
      <p className="pair-sub">{desktopWorkspace ? 'Connect to the computer that runs your agents.' : 'Connect this phone to Clipy on your computer.'}</p>
      <ol className="pair-steps">
        <li>On your computer, open <b>Settings → Linked devices</b>.</li>
        <li>Turn on access and press <b>Pair</b>.</li>
        <li>Scan the QR code or type the code here.</li>
      </ol>
      <form onSubmit={(e) => { e.preventDefault(); if (code.length === 8) void go(code); }}>
        <input value={show(code)} onChange={(e) => setCode(clean(e.target.value))} placeholder="XXXX-XXXX" inputMode="text" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} aria-label="Pairing code" />
        <button className="btn solid" disabled={busy || code.length < 8}>{busy ? 'Connecting…' : 'Connect'}</button>
      </form>
      {err && <p className="pair-err" role="alert">{err}</p>}
      <p className="pair-note">Connect to your computer’s home network or private tunnel, or scan the Cloudflare Access QR.</p>
    </div>
  );
}
