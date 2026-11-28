import { useEffect, useRef, useState } from 'react';
import { desktop, isLinkedWorkspace } from '../bridge.ts';
import { Icon } from '../ui/Icon.tsx';
import { api } from '../store.ts';
import type { PhoneAccess } from '../../../shared/types.ts';
import { WorkspaceSync } from './WorkspaceSync.tsx';

type SavedWorkspace = Awaited<ReturnType<NonNullable<typeof desktop>['linkedWorkspace']>>;
type DesktopInvite = { code: string; expiresAt: number; links: { url: string; kind: string; invite: string }[] };
const dialogEvent = 'clipy:pair-workspace';
const openPair = (value = '') => window.dispatchEvent(new CustomEvent(dialogEvent, { detail: value }));
const message = (error: unknown) => (error as Error).message.split(': Error: ').at(-1) || 'Could not connect to the workspace.';

export function WorkspaceLink({ compact = false }: { compact?: boolean }) {
  const [saved, setSaved] = useState<SavedWorkspace>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void desktop?.linkedWorkspace().then(setSaved).catch(() => {}); }, []);
  if (!desktop) return null;

  return <div className="workspace-link">
    {saved?.paired && !compact && <p><b>{saved.name || 'Linked workspace'}</b><br />{saved.origin}</p>}
    <div className="workspace-actions">
      {saved?.paired && !isLinkedWorkspace && <button className="btn primary" type="button" disabled={busy}
        onClick={async () => {
          setBusy(true); setError('');
          try { await desktop!.reconnectWorkspace(); }
          catch (error) { setError(message(error)); }
          finally { setBusy(false); }
        }}>{busy ? 'Opening…' : 'Open saved workspace'}</button>}
      <button className={'btn ' + (compact ? 'ghost' : 'sm')} type="button" onClick={() => openPair(saved?.paired ? '' : saved?.origin || '')}>
        <Icon name="link" size={14} />{saved?.paired ? 'Use another invite' : 'Connect to another computer'}
      </button>
      {saved?.paired && !compact && <button className="btn sm ghost" type="button" onClick={async () => {
        try { await desktop!.forgetWorkspace(); setSaved(null); setError(''); } catch (error) { setError(message(error)); }
      }}>Forget link</button>}
    </div>
    {error && <p className="hint warn" role="alert">{error}</p>}
  </div>;
}

export function WorkspaceDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState(false);
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const destination = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!desktop) return;
    const receive = (invite: string) => {
      setAddress(invite);
      setCode('');
      setError('');
      setShown(true);
    };
    const event = (e: Event) => receive((e as CustomEvent<string>).detail || '');
    const off = desktop.onWorkspaceInvite(receive);
    window.addEventListener(dialogEvent, event);
    void desktop.workspaceInvite().then((value) => { if (value !== null) receive(value); }).catch(() => {});
    return () => { off(); window.removeEventListener(dialogEvent, event); };
  }, []);

  useEffect(() => {
    const window = dialog.current;
    if (!shown || !window) return;
    if (!window.open) window.showModal();
    const field = address ? codeInput.current : destination.current;
    field?.focus();
    return () => { if (window.open) window.close(); };
  // Keep focus in the field the user is typing in when its value changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  if (!desktop || !shown) return null;

  function close() {
    if (busy) return;
    setShown(false);
    void desktop!.clearWorkspaceInvite();
  }
  const target = URL.parse(address);
  const invitedHost = target?.protocol === 'clipy:' ? target.searchParams.get('host')
    : target?.origin === 'https://clipy-86f.pages.dev' && target.pathname.startsWith('/connect')
      ? new URLSearchParams(target.hash.slice(1)).get('host') : null;

  return (
    <dialog className="workspace-dialog" ref={dialog} aria-labelledby="workspace-dialog-title"
      onCancel={(e) => { e.preventDefault(); close(); }}>
      <button className="icon-btn workspace-close" type="button" disabled={busy} aria-label="Close" onClick={close}><Icon name="x" size={17} /></button>
      <span className="workspace-emblem"><Icon name="screen" size={23} /></span>
      <h1 id="workspace-dialog-title">Connect to a workspace</h1>
      <p>{invitedHost ? 'Enter the code shown on the computer hosting this workspace.' : 'Paste an invite from the other computer. You’ll find it in Settings → Linked devices.'}</p>
      <form onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !address.trim() || code.length !== 8) return;
        setBusy(true); setError('');
        try { await desktop!.openWorkspace(address.trim(), code); }
        catch (error) { setError(message(error)); setBusy(false); }
      }}>
        {invitedHost ? <div className="workspace-destination"><Icon name="link" size={15} /><span>{invitedHost}</span>
          <button type="button" className="btn sm ghost" disabled={busy} onClick={() => { setAddress(''); requestAnimationFrame(() => destination.current?.focus()); }}>Change</button>
        </div> : <label>Invite link or address
          <input ref={destination} value={address} disabled={busy} onChange={(e) => setAddress(e.target.value)}
            placeholder="Paste a Clipy invite" autoComplete="off" spellCheck={false} />
        </label>}
        <label>Pairing code
          <input className="workspace-code" ref={codeInput} value={code.length > 4 ? code.slice(0, 4) + '-' + code.slice(4) : code}
            disabled={busy} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
            placeholder="XXXX-XXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        </label>
        {error && <p className="hint warn" role="alert">{error}</p>}
        <footer>
          <span>This computer stays signed in.</span>
          <button className="btn primary" disabled={busy || !address.trim() || code.length !== 8}>
            {busy ? 'Connecting…' : 'Open workspace'}<Icon name="arrowRight" size={15} />
          </button>
        </footer>
      </form>
    </dialog>
  );
}

export function InviteDesktop({ access, enabled, loading }: { access: PhoneAccess | null; enabled: () => Promise<void>; loading: boolean }) {
  const [invite, setInvite] = useState<DesktopInvite | null>(null);
  const [index, setIndex] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!invite) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((invite.expiresAt - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [invite]);
  const create = async () => {
    setBusy(true); setStatus('');
    try {
      if (!access?.enabled) await enabled();
      const result = await api<DesktopInvite>('POST', '/api/phone-access/desktop-invite');
      setRemaining(Math.max(0, Math.ceil((result.expiresAt - Date.now()) / 1000)));
      setInvite(result); setIndex(0);
    } catch (error) { setStatus(message(error)); }
    finally { setBusy(false); }
  };
  const link = invite?.links[index];
  const ready = !!link && remaining > 0 && !!access?.enabled;
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setStatus(label + ' copied.'); }
    catch { setStatus('Copy the ' + label.toLowerCase() + ' from the field.'); }
  }
  return <div className="workspace-link">
    <p>Send an invite to your other PC. Open it there and enter the code to use this workspace in Clipy Desktop.</p>
    <div className="workspace-actions"><button className="btn sm primary" disabled={busy || loading} onClick={() => void create()}>
      <Icon name="link" size={14} />{busy ? 'Creating…' : ready ? 'New desktop invite' : 'Create desktop invite'}
    </button></div>
    {ready && link && invite && <>
      {invite.links.length > 1 && <label className="workspace-select">Connection
        <select value={index} onChange={(e) => setIndex(Number(e.target.value))}>
          {invite.links.map((item, i) => <option key={item.url} value={i}>{({ lan: 'Local network', tailscale: 'Tailscale', private: 'Private tunnel', cloudflare: 'Cloudflare Access' } as Record<string, string>)[item.kind]} · {item.url}</option>)}
        </select>
      </label>}
      <label className="workspace-select">Invite link
        <input readOnly value={link.invite} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <div className="workspace-invite-code"><div><span>Pairing code</span><b>{invite.code}</b></div>
        <span>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</span>
      </div>
      <div className="workspace-actions">
        <button className="btn sm" onClick={() => void copy(link.invite, 'Invite link')}>Copy link</button>
        <button className="btn sm ghost" onClick={() => void copy(invite.code, 'Code')}>Copy code</button>
      </div>
    </>}
    {invite && !remaining && <p>That invite expired. Create a new one to connect.</p>}
    {status && <p className="hint" role="status">{status}</p>}
  </div>;
}

export function WorkspaceConnection({ initial = false }: { initial?: boolean }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <div className={initial ? 'workspace-offline-screen' : 'workspace-offline-strip'}>
    <div>
      {initial && <img src="./logo-mark.svg" alt="" width={56} height={98} />}
      <strong>{initial ? 'Connecting to your workspace…' : 'Your linked computer is offline.'}</strong>
      <p>{error || 'Keep Clipy running on the other computer and check your network.'}</p>
    </div>
    <div className="workspace-actions">
      <button className="btn sm" disabled={busy} onClick={async () => {
        setBusy(true); setError('');
        try { await desktop?.reconnectWorkspace(); }
        catch (error) { setError(message(error)); }
        finally { setBusy(false); }
      }}>{busy ? 'Reconnecting…' : 'Reconnect'}</button>
      <button className="btn sm ghost" onClick={() => void desktop?.localWorkspace()}>Open local workspace</button>
    </div>
    {initial && <WorkspaceSync compact />}
    {error && <WorkspaceLink compact />}
  </div>;
}
