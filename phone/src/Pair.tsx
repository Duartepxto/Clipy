import { useEffect, useRef, useState } from 'react';
import '../../android/app/src/main/assets/intro.js';
import { pair } from './store.ts';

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
    try { await pair(c); history.replaceState(null, '', location.pathname); }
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
      <h1>Olá! Sou o <em>Clipy</em>.</h1>
      <p className="pair-sub">Liga este telemóvel ao Clipy do teu computador.</p>
      <ol className="pair-steps">
        <li>No computador abre <b>Definições → Telemóvel</b>.</li>
        <li>Liga o acesso e carrega em <b>Emparelhar</b>.</li>
        <li>Lê o QR code ou escreve o código aqui.</li>
      </ol>
      <form onSubmit={(e) => { e.preventDefault(); if (code.length === 8) void go(code); }}>
        <input value={show(code)} onChange={(e) => setCode(clean(e.target.value))} placeholder="XXXX-XXXX" inputMode="text" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} aria-label="Código de emparelhamento" />
        <button className="btn solid" disabled={busy || code.length < 8}>{busy ? 'A ligar…' : 'Ligar'}</button>
      </form>
      {err && <p className="pair-err" role="alert">{err}</p>}
      <p className="pair-note">O computador e o telemóvel têm de estar na mesma rede, ou ligados pelo Tailscale.</p>
    </div>
  );
}
