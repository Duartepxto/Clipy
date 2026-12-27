// Ferramentas à mão, em ícones pequenos no topo do agente em foco: ecrã do
// computador, ficheiros, editor de texto, comandos, browser e telemóvel.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { Agent, SystemKey } from '../../../shared/types.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { api, setUi, showArtifact, useStore } from '../store.ts';
import { Panel } from '../ui/kit.tsx';
import { isLinkedWorkspace } from '../bridge.ts';
import { Servers } from './Servers.tsx';
import { CommandsList } from './SystemPanels.tsx';

const TerminalView = lazy(() => import('./Terminal.tsx'));

interface Tool { key: SystemKey | 'screen'; label: string; icon: IconName; hint: string }
const TOOLS: Tool[] = [
  { key: 'screen', label: 'Screen', icon: 'screen', hint: 'See this computer’s screen' },
  { key: 'files', label: 'Files', icon: 'folder', hint: 'File explorer' },
  { key: 'editor', label: 'Editor', icon: 'edit', hint: 'Text editor' },
  { key: 'changes', label: 'Changes', icon: 'diff', hint: 'What changed in the files' },
  { key: 'term', label: 'Terminal', icon: 'terminal', hint: 'Terminal, project servers and what it ran' },
  { key: 'browser', label: 'Browser', icon: 'globe', hint: 'Open the agent’s browser' },
  { key: 'phone', label: 'Phone', icon: 'phone', hint: 'Android emulator or phone' },
];

export function ToolRail({ agent }: { agent: Agent }) {
  const panel = useStore((s) => s.ui.panel);
  const [busy, setBusy] = useState(false);
  const go = async (t: Tool) => {
    if (t.key === 'screen') {
      if (busy) return;
      setBusy(true);
      try { const art = await api<{ id: string }>('POST', `/api/agents/${agent.id}/screen`); showArtifact(art.id); } finally { setBusy(false); }
      return;
    }
    setUi((u) => ({ panel: u.panel === t.key ? null : (t.key as SystemKey), stage: null, chatOpen: true }));
  };
  return (
    <div className="toolrail" data-tour="tools" role="toolbar" aria-label="Tools">
      {TOOLS.map((t) => (
        <button key={t.key} className={`tool-btn ${panel === t.key ? 'on' : ''} ${t.key === 'screen' && busy ? 'busy' : ''}`} onClick={() => void go(t)} aria-label={t.hint}>
          <Icon name={t.icon} size={17} />
          <span className="tool-tip"><b>{t.label}</b></span>
        </button>
      ))}
    </div>
  );
}

export const TermPanel = ({ agent }: { agent: Agent }) => (
  <Panel icon="terminal" kicker="" title="Terminal" tabs={[
    // o terminal e os servidores são deste computador: numa equipa ligada só se vê o que correu
    ...(isLinkedWorkspace ? [] : [
      { id: 'term', label: 'Terminal', render: () => <Suspense fallback={null}><TerminalView agentId={agent.id} /></Suspense> },
      { id: 'servers', label: 'Servers', render: () => <Panel icon="terminal" kicker="" title=""><Servers cwd={agent.cwd} agentId={agent.id} /></Panel> },
    ]),
    { id: 'ran', label: `What ${agent.name} ran`, render: () => <Panel icon="terminal" kicker="" title=""><CommandsList agent={agent} /></Panel> },
  ]} />
);

// ── Editor de texto ──
interface Entry { name: string; path: string; dir: boolean; size: number; secret: boolean }
export function EditorPanel({ agent }: { agent: Agent }) {
  const [dir, setDir] = useState('');
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [file, setFile] = useState<string | null>(null);
  const [orig, setOrig] = useState('');
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [err, setErr] = useState<string | null>(null);
  const dirty = file !== null && text !== orig;
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setErr(null);
    api<{ entries: Entry[] }>('GET', `/api/agents/${agent.id}/files?path=${encodeURIComponent(dir)}`).then((r) => setEntries(r.entries)).catch((e) => setErr((e as Error).message));
  }, [agent.id, dir]);

  const open = async (e: Entry) => {
    if (e.dir) { setDir(e.path); return; }
    if (dirty && !confirm('You have unsaved changes. Discard them?')) return;
    try {
      const r = await api<{ text: string; mime: string }>('GET', `/api/agents/${agent.id}/file?path=${encodeURIComponent(e.path)}`);
      if (!r.mime.startsWith('text') && r.text === '') { setErr('This isn’t a text file.'); return; }
      setErr(null); setFile(e.path); setOrig(r.text); setText(r.text); setState('idle');
    } catch (x) { setErr((x as Error).message); }
  };
  const save = async () => {
    if (!file || !dirty) return;
    setState('saving');
    try { await api('PUT', `/api/agents/${agent.id}/file`, { path: file, text }); setOrig(text); setState('saved'); setTimeout(() => setState('idle'), 1600); }
    catch (x) { setState('error'); setErr((x as Error).message); }
  };
  const crumbs = dir ? dir.split('/') : [];
  return (
    <Panel icon="edit" kicker="Editor" title={file ? file.split('/').pop() : 'Pick a file'} fill>
      <div className="files">
        <div className="tree">
          <div className="crumbs">
            <button onClick={() => setDir('')}>{agent.name}</button>
            {crumbs.map((c, i) => <span key={i}>/<button onClick={() => setDir(crumbs.slice(0, i + 1).join('/'))}>{c}</button></span>)}
          </div>
          {entries?.length === 0 && <div className="hint">Empty folder.</div>}
          {entries?.map((e) => (
            <button key={e.path} className={`entry ${file === e.path ? 'on' : ''}`} onClick={() => void open(e)}>
              <Icon name={e.dir ? 'folder' : 'file'} size={14} /><span>{e.name}</span>
            </button>
          ))}
        </div>
        <div className="file-view">
          {err && <div className="hint warn" style={{ padding: '10px 14px' }}>{err}</div>}
          {file === null ? <div className="empty-panel"><Icon name="edit" size={28} /><p>Pick a file to edit.</p></div> : (
            <>
              <div className="file-bar">
                <span className="mono">{file}</span>
                {dirty && <em className="dirty">unsaved</em>}
                {state === 'saved' && <em className="saved"><Icon name="check" size={12} /> saved</em>}
                <span className="grow" />
                <button className="btn sm primary" disabled={!dirty || state === 'saving'} onClick={() => void save()}>Save</button>
              </div>
              <textarea
                ref={area} className="editor-area" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); }
                  else if (e.key === 'Tab') {
                    e.preventDefault();
                    const el = e.currentTarget, a = el.selectionStart, b = el.selectionEnd;
                    setText(text.slice(0, a) + '  ' + text.slice(b));
                    requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = a + 2; });
                  }
                }}
              />
            </>
          )}
        </div>
      </div>
    </Panel>
  );
}

// ── Telemóvel: emulador Android dentro da app (agent/Emulator.tsx) ──
export { PhonePanel } from './Emulator.tsx';
