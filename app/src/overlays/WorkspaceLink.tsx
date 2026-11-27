import { useEffect, useState } from 'react';
import { desktop } from '../bridge.ts';
import { Icon } from '../ui/Icon.tsx';

export function WorkspaceLink({ compact = false }: { compact?: boolean }) {
  const [expanded, setExpanded] = useState(!compact);
  const [address, setAddress] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void desktop?.linkedWorkspace().then((url) => { setAddress(url || ''); setSaved(url || ''); });
  }, []);

  if (!desktop) return null;
  if (!expanded) return <button type="button" className="btn ghost" onClick={() => setExpanded(true)}>Connect to another computer</button>;
  async function open() {
    setBusy(true);
    setError('');
    try {
      await desktop!.openWorkspace(address.trim());
      setSaved(await desktop!.linkedWorkspace() || '');
    } catch (error) {
      setError((error as Error).message.split(': Error: ').at(-1) || 'Could not open the workspace.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="workspace-link">
      <p>On the computer with your agents, open <b>Settings → Linked devices</b>, turn on access and choose <b>Pair → Windows / browser</b>. Use the address and code shown there.</p>
      <label className="wel-field"><span>Workspace address</span>
        <input type="url" value={address} onChange={(event) => setAddress(event.target.value)}
          placeholder="http://192.168.1.20:8878" autoComplete="off" spellCheck={false}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (address.trim() && !busy) void open(); } }} />
      </label>
      <div className="workspace-actions">
        <button type="button" className="btn primary" disabled={busy || !address.trim()} onClick={() => void open()}><Icon name="screen" size={14} />{busy ? 'Connecting…' : 'Open workspace'}</button>
        {saved && <button type="button" className="btn ghost" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await desktop!.forgetWorkspace(); setSaved(''); setAddress(''); setError(''); }
          catch (error) { setError((error as Error).message); }
          finally { setBusy(false); }
        }}>Forget link</button>}
        {compact && <button type="button" className="btn ghost" onClick={() => setExpanded(false)}>Back</button>}
      </div>
      {error && <p className="hint warn" role="alert">{error}</p>}
    </div>
  );
}
