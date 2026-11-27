import { useEffect, useRef, useState } from 'react';
import type { Agent, Artifact } from '../../../shared/types.ts';
import { openExternal, openPath, revealPath, isDesktop, isLinkedWorkspace, workspacePath } from '../bridge.ts';
import { Markdown } from '../chat/Markdown.tsx';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { setUi, useStore } from '../store.ts';

/** O palco: o que um agente te mostra, ao lado da coluna, à escala real. */
export function Stage({ artifact, agent }: { artifact: Artifact; agent: Agent }) {
  const st = useStore((s) => s.live[agent.id]?.state || 'idle');
  const kind = artifact.kind === 'screen' ? 'screen' : artifact.kind === 'url' ? 'web' : (artifact.path?.split('.').pop() || 'file').toLowerCase();
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setUi({ stage: null }); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, []);
  return (
    <section className="stage">
      <div className="stage-head">
        <Face shape={agent.shape} color={agent.color} size={28} state={st} />
        <span className="stage-who"><b style={{ color: agent.color }}>{agent.name}</b> is showing you</span>
        <span className="chip">{artifact.title}<em>{kind}</em></span>
        <span className="grow" />
        {artifact.path && isDesktop && !isLinkedWorkspace && <button className="icon-btn" title="Show in folder" onClick={() => revealPath(artifact.path!)}><Icon name="folder" size={15} /></button>}
        {artifact.path && isDesktop && !isLinkedWorkspace && <button className="icon-btn" title="Open with the default app" onClick={() => openPath(artifact.path!)}><Icon name="external" size={15} /></button>}
        {artifact.url && <button className="icon-btn" title="Open in the browser" onClick={() => openExternal(artifact.url!)}><Icon name="external" size={15} /></button>}
        <button className="btn sm" onClick={() => setUi({ stage: null })}>Back to the map <kbd>esc</kbd></button>
      </div>
      {artifact.note && <div className="stage-note">{artifact.note}</div>}
      <div className="stage-body"><Viewer artifact={artifact} /></div>
    </section>
  );
}

function Viewer({ artifact }: { artifact: Artifact }) {
  if (artifact.kind === 'screen') return <ScreenView />;
  if (artifact.kind === 'url') return <iframe className="frame" src={artifact.url} sandbox="allow-scripts allow-forms allow-popups" title={artifact.title} />;
  const base = artifact.path!.split(/[\\/]/).pop()!;
  const src = workspacePath(`/api/artifacts/${artifact.id}/raw/${encodeURIComponent(base)}`);
  const mime = artifact.mime || '';
  if (mime.startsWith('text/html')) return <iframe className="frame white" src={src} sandbox="allow-scripts allow-forms allow-popups allow-modals" title={artifact.title} />;
  if (mime.startsWith('image/')) return <div className="img-view"><img src={src} alt={artifact.title} /></div>;
  if (mime === 'application/pdf') return <iframe className="frame white" src={src} title={artifact.title} />;
  if (mime.startsWith('video/')) return <div className="img-view"><video src={src} controls /></div>;
  return <TextView src={src} markdown={mime.startsWith('text/markdown')} name={base} />;
}

function TextView({ src, markdown, name }: { src: string; markdown: boolean; name: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => { void fetch(src).then((r) => r.text()).then(setText).catch(() => setText('(couldn’t read the file)')); }, [src]);
  if (text === null) return <div className="loading">A abrir…</div>;
  if (markdown) return <div className="doc-view"><Markdown text={text} /></div>;
  const lang = name.split('.').pop();
  return <div className="doc-view code-view"><Markdown text={'```' + lang + '\n' + text.slice(0, 300_000) + '\n```'} /></div>;
}

/** Ecrã do computador ao vivo (captura do sistema). */
function ScreenView() {
  const v = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    let stream: MediaStream | null = null;
    if (!on) return;
    navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false })
      .then((s) => { stream = s; if (v.current) v.current.srcObject = s; })
      .catch((e) => { setErr(e.message || 'No permission to see the screen'); setOn(false); });
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [on]);
  if (!on) {
    return (
      <div className="screen-gate">
        <Icon name="screen" size={36} />
        <h3>See the screen live</h3>
        <p>The agent wants to show you the screen of the computer it’s working on. Nothing is recorded or leaves your PC.</p>
        {err && <p className="err">{err}</p>}
        <button className="btn primary" onClick={() => { setErr(null); setOn(true); }}>Show screen</button>
      </div>
    );
  }
  return (
    <div className="screen-live">
      <span className="live-dot">● AO VIVO</span>
      <video ref={v} autoPlay muted playsInline />
    </div>
  );
}
