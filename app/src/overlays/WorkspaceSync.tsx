import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { desktop, isLinkedWorkspace, pickFolder, type SyncWorkspaceStatus } from '../bridge.ts';
import { Icon } from '../ui/Icon.tsx';

type Setup = 'create' | 'join';
const errorMessage = (error: unknown) => (error as Error).message.split(': Error: ').at(-1) || 'Workspace sync failed.';
const leaf = (folder: string) => folder.split(/[\\/]/).at(-1) || folder;

export function WorkspaceSync({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState<SyncWorkspaceStatus>();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState('');
  const refresh = () => { void desktop?.syncStatus().then(setStatus).catch(() => {}); };
  useEffect(() => {
    if (!desktop) return;
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, []);
  if (!desktop || !status) return null;

  async function action(fn: () => Promise<unknown>) {
    setBusy(true); setNotice('');
    try { await fn(); refresh(); }
    catch (error) { setNotice(errorMessage(error)); }
    finally { setBusy(false); }
  }

  return <div className="workspace-link">
    {!compact && !status.configured && <p>Keep a local copy of the same workspace on both PCs. Use OneDrive or another synced folder to transfer encrypted versions.</p>}
    {!compact && status.configured && <div className="sync-status" role="status">
      <b>{status.name}</b>
      <p>{status.detail || 'Ready to open'}</p>
      {status.savedAt > 0 && <time dateTime={new Date(status.savedAt).toISOString()}>Last saved {new Date(status.savedAt).toLocaleString()}</time>}
    </div>}
    <div className="workspace-actions">
      {status.configured && (!status.active || isLinkedWorkspace) ? <button className="btn sm primary" type="button" disabled={busy}
        onClick={() => void action(() => desktop!.syncOpen())}>Open synced workspace</button> : null}
      {status.active && !isLinkedWorkspace && <button className="btn sm primary" type="button" disabled={busy || status.phase === 'syncing'}
        onClick={() => void action(async () => setStatus(await desktop!.syncNow()))}>{status.phase === 'incoming' ? 'Open latest version' : 'Sync now'}</button>}
      {status.configured && !compact && <button className="btn sm" type="button" disabled={busy}
        onClick={() => void action(async () => { await desktop!.syncCopyKey(); setNotice('Key copied. Share it only with the person linking the other PC.'); })}>Copy workspace key</button>}
      {!status.configured && !compact && !isLinkedWorkspace && <button className="btn sm primary" type="button" onClick={() => setSetup('create')}>Create synced workspace</button>}
      {!status.configured && <button className={compact ? 'btn ghost' : 'btn sm'} type="button" onClick={() => setSetup('join')}>Join synced workspace</button>}
      {status.active && !compact && !isLinkedWorkspace && <button className="btn sm ghost" type="button" onClick={() => void desktop!.localWorkspace()}>Open local workspace</button>}
    </div>
    {status.active && !isLinkedWorkspace && status.phase === 'conflict' && <div className="sync-conflict">
      {confirm ? <>
        <p>Continue from this PC’s copy. The other changes remain in the encrypted version history.</p>
        <div className="workspace-actions">
          <button className="btn sm" type="button" disabled={busy} onClick={() => void action(async () => {
            setStatus(await desktop!.syncNow(true));
            setConfirm(false);
          })}>Keep this PC’s version</button>
          <button className="btn sm ghost" type="button" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
        </div>
      </> : <button className="btn sm" type="button" onClick={() => setConfirm(true)}>Resolve sync conflict</button>}
    </div>}
    {notice && <p className="hint" role="status">{notice}</p>}
    {setup && createPortal(<SyncSetup kind={setup} close={() => setSetup(null)} onDone={setStatus} />, document.body)}
  </div>;
}

function SyncSetup({ kind, close, onDone }: { kind: Setup; close: () => void; onDone: (status: SyncWorkspaceStatus) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [candidates, setCandidates] = useState<string[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const [folder, setFolder] = useState('');
  const [name, setName] = useState('My Clipy workspace');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const create = kind === 'create';
  useEffect(() => {
    const popup = dialog.current;
    popup?.showModal();
    if (create) void desktop?.syncProjects().then(setCandidates).catch(() => {});
    return () => popup?.close();
  }, [create]);

  async function choose(action: () => Promise<string | null>, save: (folder: string) => void) {
    setError('');
    try { const selected = await action(); if (selected) save(selected); }
    catch (error) { setError(errorMessage(error)); }
  }

  return <dialog ref={dialog} className="workspace-dialog sync-dialog" aria-labelledby="sync-title"
    onCancel={(e) => { e.preventDefault(); if (!busy) close(); }}>
    <button className="icon-btn workspace-close" type="button" disabled={busy} onClick={close} aria-label="Close"><Icon name="x" size={17} /></button>
    <span className="workspace-emblem"><Icon name="folder" size={23} /></span>
    <h1 id="sync-title">{create ? 'Create a synced workspace' : 'Join a synced workspace'}</h1>
    <p>{create ? 'Copy your workspace and the project folders you choose. You’ll get a key to open the copy on your other PC.'
      : 'Choose the .clipy folder from your sync service and enter the workspace key shown on the other PC.'}</p>
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (busy) return;
      setBusy(true); setError('');
      try {
        const result = create ? await desktop!.syncCreate(folder, name, projects) : await desktop!.syncJoin(folder, code.trim());
        onDone(result); close();
      } catch (error) { setError(errorMessage(error)); }
      finally { setBusy(false); }
    }}>
      {create && <label>Workspace name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={64} required disabled={busy} /></label>}
      <div className="sync-folder-row">
        <span>{folder ? leaf(folder) : create ? 'Sync location' : 'Workspace folder'}{folder && <small title={folder}>{folder}</small>}</span>
        <button type="button" className="btn sm" disabled={busy} onClick={() => void choose(() => desktop!.syncFolder(kind), setFolder)}>{folder ? 'Change' : 'Choose folder'}</button>
      </div>
      {create ? <fieldset className="sync-projects">
        <legend>Project folders</legend>
        {[...new Set([...candidates, ...projects])].map((path) => <label key={path}>
          <input type="checkbox" disabled={busy} checked={projects.includes(path)}
            onChange={(e) => setProjects(e.target.checked ? [...projects, path] : projects.filter((item) => item !== path))} />
          <span>{leaf(path)}<small title={path}>{path}</small></span>
        </label>)}
        <button type="button" className="btn sm ghost" disabled={busy} onClick={() => void choose(() => pickFolder(),
          (path) => setProjects((list) => [...new Set([...list, path])]))}><Icon name="plus" size={14} />Add project folder</button>
      </fieldset> : <label>Workspace key<input type="password" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} required disabled={busy} /></label>}
      {error && <p className="hint warn" role="alert">{error}</p>}
      <footer>
        <span>{busy ? 'Preparing your local copy…' : 'Files in the sync folder are encrypted.'}</span>
        <button className="btn primary" disabled={busy || !folder || (create ? !name.trim() : code.trim().length !== 43)}>
          {create ? 'Create workspace' : 'Join workspace'}
        </button>
      </footer>
    </form>
  </dialog>;
}
