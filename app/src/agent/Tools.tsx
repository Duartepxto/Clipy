// Ferramentas à mão, em ícones pequenos no topo do agente em foco: ecrã do
// computador, ficheiros, editor de texto, comandos, browser e telemóvel.
import { useEffect, useRef, useState } from 'react';
import type { Agent, SystemKey } from '../../../shared/types.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { api, setUi, showArtifact, useStore } from '../store.ts';
import { CommandsList, PanelHead } from './SystemPanels.tsx';

interface Tool { key: SystemKey | 'screen'; label: string; icon: IconName; hint: string }
const TOOLS: Tool[] = [
  { key: 'screen', label: 'Ecrã', icon: 'screen', hint: 'Ver o ecrã deste computador' },
  { key: 'files', label: 'Ficheiros', icon: 'folder', hint: 'Explorador de ficheiros' },
  { key: 'editor', label: 'Editor', icon: 'edit', hint: 'Editor de texto' },
  { key: 'term', label: 'Comandos', icon: 'terminal', hint: 'Comandos que correu' },
  { key: 'browser', label: 'Browser', icon: 'globe', hint: 'Páginas que abriu' },
  { key: 'phone', label: 'Telemóvel', icon: 'phone', hint: 'Emulador ou telemóvel Android' },
];

export function Dock({ agent, x }: { agent: Agent; x: number }) {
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
    <div className="dock" style={{ left: Math.max(x, 262) }} onPointerDown={(e) => e.stopPropagation()} role="toolbar" aria-label="Ferramentas">
      {TOOLS.map((t, i) => (
        <button key={t.key} className={`dock-btn ${panel === t.key ? 'on' : ''} ${t.key === 'screen' && busy ? 'busy' : ''}`} style={{ animationDelay: `${0.25 + i * 0.05}s` }} onClick={() => void go(t)} aria-label={t.hint}>
          <Icon name={t.icon} size={16} />
          <span className="dock-tip"><b>{t.label}</b><i>{t.hint}</i></span>
        </button>
      ))}
    </div>
  );
}

export const TermPanel = ({ agent }: { agent: Agent }) => (
  <section className="panel">
    <PanelHead icon="terminal" title="Comandos" sub="o que correu neste computador" />
    <CommandsList agent={agent} />
  </section>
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
    if (dirty && !confirm('Há alterações por guardar. Descartar?')) return;
    try {
      const r = await api<{ text: string; mime: string }>('GET', `/api/agents/${agent.id}/file?path=${encodeURIComponent(e.path)}`);
      if (!r.mime.startsWith('text') && r.text === '') { setErr('Este ficheiro não é de texto.'); return; }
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
    <section className="panel">
      <PanelHead icon="edit" title="Editor" sub={file || 'escolhe um ficheiro de texto'} />
      <div className="files">
        <div className="tree">
          <div className="crumbs">
            <button onClick={() => setDir('')}>{agent.name}</button>
            {crumbs.map((c, i) => <span key={i}>/<button onClick={() => setDir(crumbs.slice(0, i + 1).join('/'))}>{c}</button></span>)}
          </div>
          {entries?.length === 0 && <div className="hint">Pasta vazia.</div>}
          {entries?.map((e) => (
            <button key={e.path} className={`entry ${file === e.path ? 'on' : ''}`} onClick={() => void open(e)}>
              <Icon name={e.dir ? 'folder' : 'file'} size={14} /><span>{e.name}</span>
            </button>
          ))}
        </div>
        <div className="file-view">
          {err && <div className="hint warn" style={{ padding: '10px 14px' }}>{err}</div>}
          {file === null ? <div className="empty-panel"><Icon name="edit" size={28} /><p>Escolhe um ficheiro para editar.</p></div> : (
            <>
              <div className="file-bar">
                <span className="mono">{file}</span>
                {dirty && <em className="dirty">por guardar</em>}
                {state === 'saved' && <em className="saved"><Icon name="check" size={12} /> guardado</em>}
                <span className="grow" />
                <button className="btn sm primary" disabled={!dirty || state === 'saving'} onClick={() => void save()}>Guardar</button>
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
    </section>
  );
}

// ── Telemóvel: o ecrã de um emulador ou telemóvel Android (via adb) ──
export function PhonePanel({ agent }: { agent: Agent }) {
  const [info, setInfo] = useState<{ adb: boolean; devices: string[] } | null>(null);
  const [tick, setTick] = useState(0);
  const [shot, setShot] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    const load = () => api<{ adb: boolean; devices: string[] }>('GET', '/api/phone').then((r) => { if (!off) setInfo(r); }).catch(() => { if (!off) setInfo({ adb: false, devices: [] }); });
    void load();
    const t = setInterval(load, 6000);
    return () => { off = true; clearInterval(t); };
  }, [tick]);
  const on = !!info?.devices.length;
  useEffect(() => {
    if (!on) { setShot(null); return; }
    let off = false, url: string | null = null;
    const frame = async () => {
      try {
        const r = await fetch(`/api/phone/screen?t=${Date.now()}`);
        if (!r.ok || off) return;
        const next = URL.createObjectURL(await r.blob());
        if (off) { URL.revokeObjectURL(next); return; }
        if (url) URL.revokeObjectURL(url);
        url = next; setShot(next);
      } catch { /* sem ecrã desta vez */ }
    };
    void frame();
    const t = setInterval(frame, 1400);
    return () => { off = true; clearInterval(t); if (url) URL.revokeObjectURL(url); };
  }, [on]);
  return (
    <section className="panel">
      <PanelHead icon="phone" title="Telemóvel" sub={on ? info!.devices[0] : `onde ${agent.name} pode testar apps`}>
        <button className="btn sm" onClick={() => setTick((n) => n + 1)}>Procurar</button>
      </PanelHead>
      <div className="phone-stage">
        <div className={`phone-frame ${on ? 'live' : ''}`}>
          <i className="phone-notch" />
          {shot ? <img src={shot} alt="Ecrã do telemóvel" /> : <div className="phone-empty"><Icon name="phone" size={30} /><span>{info === null ? 'A procurar…' : 'Sem telemóvel ligado'}</span></div>}
        </div>
        {!on && info && (
          <div className="phone-help">
            <b>{info.adb ? 'Nenhum telemóvel ou emulador a correr.' : 'O adb não está instalado.'}</b>
            <p>{info.adb
              ? 'Liga um telemóvel Android com depuração USB, ou abre um emulador no Android Studio. Quando aparecer, o ecrã dele fica aqui ao vivo.'
              : 'Instala as “platform-tools” do Android (traz o adb) e liga um telemóvel ou emulador. Depois carrega em Procurar.'}</p>
          </div>
        )}
      </div>
    </section>
  );
}
