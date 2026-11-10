import { useEffect, useState } from 'react';
import type { Agent, Routine } from '../../../shared/types.ts';
import { isDesktop, openPath, revealPath } from '../bridge.ts';
import { Markdown } from '../chat/Markdown.tsx';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, setUi, showArtifact, useStore } from '../store.ts';

function PanelHead({ icon, title, sub, children }: { icon: Parameters<typeof Icon>[0]["name"]; title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="panel-head">
      <span className="panel-ic"><Icon name={icon} size={18} /></span>
      <div className="panel-ttl">{sub && <span className="panel-kick">{sub}</span>}<b>{title}</b></div>
      <span className="grow" />
      {children}
      <button className="icon-btn" onClick={() => setUi({ panel: null })} aria-label="Fechar"><Icon name="x" size={15} /></button>
    </div>
  );
}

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
    <section className="panel">
      <PanelHead icon="folder" title="Ficheiros" sub={agent.cwd}>
        {isDesktop && <button className="btn sm" onClick={() => revealPath(agent.cwd)}>Abrir pasta</button>}
      </PanelHead>
      <div className="files">
        <div className="tree">
          <div className="crumbs">
            <button onClick={() => { setDir(''); setFile(null); }}>{agent.name}</button>
            {crumbs.map((c, i) => <span key={i}>/<button onClick={() => setDir(crumbs.slice(0, i + 1).join('/'))}>{c}</button></span>)}
          </div>
          {err && <div className="hint warn">{err}</div>}
          {entries?.length === 0 && <div className="hint">Pasta vazia. Quando {agent.name} criar ficheiros, aparecem aqui.</div>}
          {entries?.map((e) => (
            <button key={e.path} className={`entry ${file?.path === e.path ? 'on' : ''}`} onClick={() => void open(e)}>
              <Icon name={e.dir ? 'folder' : 'file'} size={14} /><span>{e.name}</span>{!e.dir && <em>{fmtSize(e.size)}</em>}
            </button>
          ))}
        </div>
        <div className="file-view">
          {!file && <div className="empty-panel"><Icon name="file" size={28} /><p>Escolhe um ficheiro para o ver.</p></div>}
          {file && (
            <>
              <div className="file-bar">
                <span className="mono">{file.path}</span>
                {file.truncated && <em>mostrado em parte</em>}
                <span className="grow" />
                {isDesktop && <button className="icon-btn" title="Abrir com a app predefinida" onClick={() => openPath(`${agent.cwd}/${file.path}`)}><Icon name="external" size={14} /></button>}
              </div>
              {isImg ? <div className="img-view"><img src={`/api/agents/${agent.id}/raw/${encodeURIComponent(file.path)}`} alt={file.path} /></div>
                : file.mime.startsWith('text/markdown') ? <div className="doc-view"><Markdown text={file.text} /></div>
                : file.text ? <div className="doc-view code-view"><Markdown text={'```' + (file.path.split('.').pop() || '') + '\n' + file.text + '\n```'} /></div>
                : <div className="empty-panel"><p>Ficheiro binário.</p></div>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

// ── Rotinas ──
const DAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

export function RoutinesPanel({ agent }: { agent: Agent }) {
  const routines = useStore((s) => s.routines.filter((r) => r.agentId === agent.id));
  const [draft, setDraft] = useState<{ title: string; prompt: string; kind: 'daily' | 'interval' | 'once'; time: string; minutes: number; days: number[]; at: string } | null>(null);
  const save = async () => {
    if (!draft?.prompt.trim()) return;
    await api('POST', '/api/routines', {
      agentId: agent.id, title: draft.title || draft.prompt.slice(0, 40), prompt: draft.prompt,
      schedule: draft.kind === 'daily' ? { kind: 'daily', time: draft.time, days: draft.days } : draft.kind === 'once' ? { kind: 'once', at: new Date(draft.at).getTime() || Date.now() + 3_600_000 } : { kind: 'interval', minutes: draft.minutes },
    });
    setDraft(null);
  };
  return (
    <section className="panel">
      <PanelHead icon="clock" title="Rotinas" sub={`trabalho que ${agent.name} faz sozinho`}>
        {!draft && <button className="btn sm primary" onClick={() => setDraft({ title: '', prompt: '', kind: 'daily', time: '09:00', minutes: 60, days: [1, 2, 3, 4, 5], at: new Date(Date.now() + 3_600_000).toISOString().slice(0, 16) })}><Icon name="plus" size={13} /> Nova rotina</button>}
      </PanelHead>
      <div className="routines">
        {draft && (
          <div className="routine-form">
            <input placeholder="Nome (ex.: Resumo da manhã)" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            <textarea rows={3} placeholder={`O que ${agent.name} deve fazer…`} value={draft.prompt} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} />
            <div className="routine-when">
              <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as 'daily' | 'interval' | 'once' })}>
                <option value="daily">Todos os dias às</option>
                <option value="interval">A cada</option>
                <option value="once">Uma vez, em</option>
              </select>
              {draft.kind === 'once' ? (
                <input type="datetime-local" value={draft.at} onChange={(e) => setDraft({ ...draft, at: e.target.value })} />
              ) : draft.kind === 'daily' ? (
                <>
                  <input type="time" value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })} />
                  <div className="days">{DAYS.map((d, i) => <button key={i} className={draft.days.includes(i) ? 'on' : ''} onClick={() => setDraft({ ...draft, days: draft.days.includes(i) ? draft.days.filter((x) => x !== i) : [...draft.days, i] })}>{d}</button>)}</div>
                </>
              ) : (
                <><input type="number" min={5} step={5} value={draft.minutes} onChange={(e) => setDraft({ ...draft, minutes: Number(e.target.value) })} /> minutos</>
              )}
            </div>
            <div className="card-actions"><button className="btn primary" onClick={() => void save()}>Guardar</button><button className="btn ghost" onClick={() => setDraft(null)}>Cancelar</button></div>
          </div>
        )}
        {!routines.length && !draft && <div className="empty-panel"><Icon name="clock" size={28} /><p>Sem rotinas. Exemplos: “todas as manhãs, resume os emails”, “a cada hora, verifica se o site está no ar”.</p></div>}
        {routines.map((r) => <RoutineRow key={r.id} r={r} agent={agent} />)}
      </div>
    </section>
  );
}

/** Próxima execução (mesma regra do servidor). */
function nextRunAt(r: Routine): number | null {
  if (!r.enabled) return null;
  const t = Date.now();
  if (r.schedule.kind === 'once') return r.lastRunAt ? null : r.schedule.at;
  if (r.schedule.kind === 'interval') return (r.lastRunAt || r.createdAt) + Math.max(5, r.schedule.minutes) * 60_000;
  const [h, m] = r.schedule.time.split(':').map(Number);
  const days = r.schedule.days?.length ? r.schedule.days : [0, 1, 2, 3, 4, 5, 6];
  for (let i = 0; i < 8; i++) {
    const d = new Date(t); d.setDate(d.getDate() + i); d.setHours(h || 0, m || 0, 0, 0);
    if (d.getTime() > t && days.includes(d.getDay())) return d.getTime();
  }
  return null;
}

function RoutineRow({ r, agent }: { r: Routine; agent: Agent }) {
  const when = r.schedule.kind === 'once'
    ? `uma vez · ${new Date(r.schedule.at).toLocaleString()}`
    : r.schedule.kind === 'daily'
      ? `${r.schedule.days && r.schedule.days.length < 7 ? r.schedule.days.map((d) => DAYS[d]).join(' ') : 'todos os dias'} às ${r.schedule.time}`
      : `a cada ${r.schedule.minutes} min`;
  const next = nextRunAt(r);
  return (
    <div className={`routine ${r.enabled ? '' : 'off'}`}>
      <Face shape={agent.shape} color={agent.color} size={36} paused={!r.enabled} state={r.enabled ? 'idle' : 'sleep'} />
      <div className="routine-txt"><b>{r.title}</b><span>{when}{next ? ` · próxima ${new Date(next).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}{r.lastRunAt ? ` · última ${new Date(r.lastRunAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ' · ainda não correu'}</span></div>
      <button className="btn sm" onClick={() => void api('POST', `/api/routines/${r.id}/run`)}>Correr agora</button>
      <button className={`switch ${r.enabled ? 'on' : ''}`} role="switch" aria-checked={r.enabled} onClick={() => void api('PATCH', `/api/routines/${r.id}`, { enabled: !r.enabled })}><i /></button>
      <button className="icon-btn" title="Apagar" onClick={() => void api('DELETE', `/api/routines/${r.id}`)}><Icon name="trash" size={14} /></button>
    </div>
  );
}

// ── Contexto ──
export function ContextPanel({ agent }: { agent: Agent }) {
  const live = useStore((s) => s.live[agent.id]);
  const threads = useStore((s) => s.threads.filter((t) => t.agentId === agent.id));
  const eng = useStore((s) => s.engines.find((e) => e.id === agent.engine));
  const ctx = live?.context;
  const pct = ctx && ctx.size ? Math.min(100, (ctx.used / ctx.size) * 100) : 0;
  return (
    <section className="panel">
      <PanelHead icon="gauge" title="Contexto" sub="o que o agente tem na cabeça agora" />
      <div className="context">
        <div className="ctx-meter">
          <div className="ctx-num"><b>{ctx ? `${Math.round(ctx.used / 1000)}k` : '—'}</b><span>de {ctx ? `${Math.round(ctx.size / 1000)}k tokens` : 'contexto (aparece depois da primeira resposta)'}</span></div>
          <div className="bar"><i style={{ width: `${pct}%`, background: pct > 80 ? 'var(--c-amber)' : agent.color }} /></div>
          {ctx?.costUsd ? <div className="hint">Custo reportado pela engine na última resposta: ${ctx.costUsd.toFixed(3)}</div> : null}
        </div>
        <dl className="ctx-list">
          <dt>Engine</dt><dd>{eng?.name} {eng?.version && `v${eng.version}`}</dd>
          <dt>Modelo</dt><dd>{eng?.models.find((m) => m.id === agent.model)?.name || agent.model}</dd>
          <dt>Pasta</dt><dd className="mono">{agent.cwd}</dd>
          <dt>Conversas</dt><dd>{threads.length}</dd>
          <dt>Instruções</dt><dd>{agent.instructions ? agent.instructions.slice(0, 280) : <span className="hint">nenhuma — define-as na ficha</span>}</dd>
        </dl>
        <p className="hint">Os números vêm da engine; o Clipy não os inventa. Quando a conversa ficar cheia, começa uma nova.</p>
      </div>
    </section>
  );
}

// ── O que já mostrou ──
export function ShownPanel({ agent }: { agent: Agent }) {
  const list = useStore((s) => s.artifacts.filter((a) => a.agentId === agent.id).sort((a, b) => b.createdAt - a.createdAt));
  const seen = useStore((s) => s.ui.seen);
  return (
    <section className="panel">
      <PanelHead icon="eye" title="Mostrou-te" sub={`${list.length} ${list.length === 1 ? 'coisa' : 'coisas'}`} />
      <div className="shown">
        {!list.length && <div className="empty-panel"><Icon name="eye" size={28} /><p>Quando {agent.name} quiser mostrar-te uma página, um documento ou o ecrã, aparece aqui e no mapa.</p></div>}
        {list.map((a) => (
          <button key={a.id} className="shown-row" onClick={() => showArtifact(a.id)}>
            <span className="art-ic"><Icon name={a.kind === 'screen' ? 'screen' : a.kind === 'url' ? 'globe' : 'file'} size={17} /></span>
            <span className="art-txt"><b>{a.title}{!seen[a.id] && <i className="new-dot" />}</b><span className="art-meta">{a.note || a.path || a.url || 'ecrã ao vivo'}</span></span>
            <span className="art-meta">{new Date(a.createdAt).toLocaleString()}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
