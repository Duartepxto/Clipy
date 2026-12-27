// Servidores de projeto: ligar, parar, abrir e ler o que escreveram. O mesmo na página do projeto e no agente.
import { useEffect, useRef, useState } from 'react';
import type { ProjectServer } from '../../../shared/types.ts';
import { openExternal } from '../bridge.ts';
import { Icon } from '../ui/Icon.tsx';
import { Field } from '../ui/kit.tsx';
import { api, useStore } from '../store.ts';

const norm = (p: string) => p.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();
const inside = (dir: string, p: string) => norm(p) === norm(dir) || norm(p).startsWith(`${norm(dir)}/`);
const WORD: Record<ProjectServer['status'], string> = { stopped: 'Off', starting: 'Starting…', running: 'Running', failed: 'Stopped with an error' };

export function Servers({ cwd, agentId }: { cwd: string; agentId?: string }) {
  const all = useStore((s) => s.servers);
  const list = all.filter((s) => inside(cwd, s.cwd) || (agentId && s.agentId === agentId));
  const [form, setForm] = useState<{ name: string; command: string } | null>(null);
  const [error, setError] = useState('');
  const add = async () => {
    if (!form?.command.trim()) return;
    setError('');
    try {
      const s = await api<ProjectServer>('POST', '/api/servers', { ...form, cwd, agentId });
      setForm(null);
      void api('POST', `/api/servers/${s.id}/start`).catch((e) => setError((e as Error).message));
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <div className="srv">
      {list.map((s) => <ServerRow key={s.id} server={s} />)}
      {!list.length && !form && <p className="td-empty">Nothing here yet. Agents start the project’s server when they need it, and it stays on so you can open it. You can also add one yourself.</p>}
      {form ? (
        <form className="srv-form" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <Field label="Command"><input className="mono" autoFocus placeholder="pnpm dev" value={form.command} onChange={(e) => setForm({ ...form, command: e.target.value })} /></Field>
          <Field label="Name"><input placeholder="web" value={form.name} maxLength={40} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <div className="kp-actions"><button type="button" className="btn sm ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn sm primary" disabled={!form.command.trim()}>Add and start</button></div>
        </form>
      ) : <button className="btn sm" onClick={() => setForm({ name: '', command: '' })}><Icon name="plus" size={13} />Add a server</button>}
      {error && <p className="hint warn" role="alert">{error}</p>}
    </div>
  );
}

function ServerRow({ server: s }: { server: ProjectServer }) {
  const on = s.status === 'running' || s.status === 'starting';
  const [log, setLog] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(false);
  const box = useRef<HTMLPreElement>(null);
  const open = log !== null;
  useEffect(() => {
    if (!open) return;
    let off = false;
    const load = () => void api<{ text: string }>('GET', `/api/servers/${s.id}/log`).then((r) => {
      if (off) return;
      const el = box.current, stick = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      setLog(r.text);
      if (stick) requestAnimationFrame(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; });
    }).catch(() => undefined);
    load();
    const t = on ? setInterval(load, 1500) : undefined;
    return () => { off = true; clearInterval(t); };
  }, [open, s.id, on, s.status]);
  const act = (what: 'start' | 'stop') => { setError(''); void api('POST', `/api/servers/${s.id}/${what}`).catch((e) => setError((e as Error).message)); };
  return (
    <div className={`srv-row ${s.status}`}>
      <div className="srv-top">
        <span className="srv-dot" aria-hidden="true" />
        <span className="srv-t"><b>{s.name}</b><em>{WORD[s.status]}{s.url ? ` · ${s.url.replace(/^https?:\/\//, '').replace(/\/$/, '')}` : ''}</em></span>
        {s.url && <button className="btn sm" onClick={() => openExternal(s.url!)}><Icon name="external" size={13} />Open</button>}
        <button className="icon-btn" title={open ? 'Hide what it printed' : 'What it printed'} aria-expanded={open} onClick={() => setLog(open ? null : '')}><Icon name="terminal" size={14} /></button>
        <button className="icon-btn" title={on ? 'Stop' : 'Start'} onClick={() => act(on ? 'stop' : 'start')}><Icon name={on ? 'stop' : 'play'} size={14} /></button>
        {!on && <button className="icon-btn" title="Remove from the list" onClick={() => setRemoving(true)}><Icon name="trash" size={14} /></button>}
      </div>
      <code className="srv-cmd" title={s.cwd}>{s.command}</code>
      {removing && <div className="proj-confirm" role="alert"><span>Remove “{s.name}” from the list? No files are touched.</span><button className="btn sm" onClick={() => setRemoving(false)}>Keep it</button><button className="btn sm danger" onClick={() => void api('DELETE', `/api/servers/${s.id}`)}>Remove</button></div>}
      {error && <p className="hint warn" role="alert">{error}</p>}
      {open && <pre className="srv-log" ref={box}>{log || 'Nothing printed yet.'}</pre>}
    </div>
  );
}
