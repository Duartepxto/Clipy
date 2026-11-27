// Ficheiros da pasta do agente (ferramenta viva, abre ao lado do chat).
import { useEffect, useState } from 'react';
import type { Agent } from '../../../shared/types.ts';
import { isDesktop, isLinkedWorkspace, openPath, revealPath, workspacePath } from '../bridge.ts';
import { Markdown } from '../chat/Markdown.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Panel } from '../ui/kit.tsx';
import { api, useStore } from '../store.ts';

// ── Ficheiros da pasta do agente ──
interface Entry { name: string; path: string; dir: boolean; size: number; mtime: number; secret: boolean }

export function FilesPanel({ agent }: { agent: Agent }) {
  const [dir, setDir] = useState('');
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [file, setFile] = useState<{ path: string; text: string; mime: string; truncated: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const items = useStore((s) => s.items); // recarrega quando o agente mexe em ficheiros
  const busy = useStore((s) => s.live[agent.id]?.runningThreads.length || 0);
  useEffect(() => {
    setErr(null);
    api<{ entries: Entry[] }>('GET', `/api/agents/${agent.id}/files?path=${encodeURIComponent(dir)}`).then((r) => setEntries(r.entries)).catch((e) => setErr(e.message));
  }, [agent.id, dir, busy, items]);
  const open = async (e: Entry) => {
    if (e.dir) { setDir(e.path); setFile(null); return; }
    const r = await api<{ text: string; mime: string; truncated: boolean }>('GET', `/api/agents/${agent.id}/file?path=${encodeURIComponent(e.path)}`);
    setFile({ path: e.path, ...r });
  };
  const crumbs = dir ? dir.split('/') : [];
  const isImg = file && /\.(png|jpe?g|gif|webp|svg)$/i.test(file.path);
  return (
    <Panel icon="folder" kicker="Files" title={agent.cwd.split(/[\\/]/).filter(Boolean).pop() || agent.cwd} fill
      actions={isDesktop && !isLinkedWorkspace && <button className="btn sm ghost" onClick={() => revealPath(agent.cwd)}>Open folder</button>}>
      <div className="files">
        <div className="tree">
          <div className="crumbs">
            <button onClick={() => { setDir(''); setFile(null); }}>{agent.name}</button>
            {crumbs.map((c, i) => <span key={i}>/<button onClick={() => setDir(crumbs.slice(0, i + 1).join('/'))}>{c}</button></span>)}
          </div>
          {err && <div className="hint warn">{err}</div>}
          {entries?.length === 0 && <div className="hint">Empty folder. When {agent.name} creates files, they show up here.</div>}
          {entries?.map((e) => (
            <button key={e.path} className={`entry ${file?.path === e.path ? 'on' : ''}`} onClick={() => void open(e)}>
              <Icon name={e.dir ? 'folder' : 'file'} size={14} /><span>{e.name}</span>{!e.dir && <em>{fmtSize(e.size)}</em>}
            </button>
          ))}
        </div>
        <div className="file-view">
          {!file && <div className="empty-panel"><Icon name="file" size={28} /><p>Pick a file to view it.</p></div>}
          {file && (
            <>
              <div className="file-bar">
                <span className="mono">{file.path}</span>
                {file.truncated && <em>partly shown</em>}
                <span className="grow" />
                {isDesktop && <button className="icon-btn" title="Open with the default app" onClick={() => openPath(`${agent.cwd}/${file.path}`)}><Icon name="external" size={14} /></button>}
              </div>
              {isImg ? <div className="img-view"><img src={workspacePath(`/api/agents/${agent.id}/raw/${encodeURIComponent(file.path)}`)} alt={file.path} /></div>
                : file.mime.startsWith('text/markdown') ? <div className="doc-view"><Markdown text={file.text} /></div>
                : file.text ? <div className="doc-view code-view"><Markdown text={'```' + (file.path.split('.').pop() || '') + '\n' + file.text + '\n```'} /></div>
                : <div className="empty-panel"><p>Binary file.</p></div>}
            </>
          )}
        </div>
      </div>
    </Panel>
  );
}

const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
