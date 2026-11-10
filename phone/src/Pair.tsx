import { useEffect, useRef, useState } from 'react';
import { Face } from '../../app/src/ui/Face.tsx';
import { pair } from './store.ts';

const clean = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const show = (c: string) => (c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c);

export function Pair() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const tried = useRef(false);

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
      <Face shape="clip" color="#e6e8eb" size={150} state={busy ? 'work' : err ? 'ask' : 'idle'} assemble />
      <h1>Clipy</h1>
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
