import { useState } from 'react';
import type { EngineId, Shape } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, openAgent, setUi, useStore } from '../store.ts';

const SHAPES: Shape[] = ['laptop', 'braces', 'lens', 'globe', 'book', 'doc', 'mail'];
const COLORS = ['#ff8a5c', '#7db4ff', '#7cf0c8', '#c6e86b', '#ff8a94', '#ffb04d', '#b9a6ff'];

/** Criar um agente — abre na coluna, nunca por cima do mapa. */
export function NewAgent({ teamId }: { teamId: string | null }) {
  const teams = useStore((s) => s.teams);
  const engines = useStore((s) => s.engines);
  const central = useStore((s) => s.agents.find((a) => a.central));
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [shape, setShape] = useState<Shape>(SHAPES[Math.floor(Math.random() * SHAPES.length)]);
  const [color, setColor] = useState(COLORS[Math.floor(Math.random() * COLORS.length)]);
  const [team, setTeam] = useState<string>(teamId || '');
  const [newTeam, setNewTeam] = useState('');
  const [engine, setEngine] = useState<EngineId>(central?.engine || 'claude');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true); setErr(null);
    try {
      let tid: string | null = team || null;
      if (team === '__new' && newTeam.trim()) tid = (await api<{ id: string }>('POST', '/api/teams', { name: newTeam.trim(), color })).id;
      else if (team === '__new') tid = null;
      const a = await api<{ id: string }>('POST', '/api/agents', { name: name.trim(), role: role.trim() || 'Agente', shape, color, teamId: tid, engine });
      if (tid && !teams.find((t) => t.id === tid)?.chiefId) await api('PATCH', `/api/teams/${tid}`, { chiefId: a.id });
      setUi({ newAgent: null });
      openAgent(a.id, 'profile');
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };

  return (
    <aside className="column new-agent">
      <header className="col-head">
        <b className="col-h">New agent</b>
        <span className="grow" />
        <button className="icon-btn" onClick={() => setUi({ newAgent: null })} aria-label="Close"><Icon name="x" size={15} /></button>
      </header>
      <div className="col-body pad">
        <div className="na-preview"><Face shape={shape} color={color} size={150} state="happy" /><b style={{ color }}>{name || 'No name'}</b><span>{role || 'what they do'}</span></div>
        <label className="field"><span>Name</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="E.g. Atlas" maxLength={24} /></label>
        <label className="field"><span>What they do</span><input value={role} onChange={(e) => setRole(e.target.value)} placeholder="E.g. Market research" /></label>
        <div className="field"><span>Shape</span><div className="look-row">{SHAPES.map((s) => <button key={s} className={shape === s ? 'on' : ''} onClick={() => setShape(s)}><Face shape={s} color={color} size={40} paused /></button>)}</div></div>
        <div className="field"><span>Colour</span><div className="look-row colors">{COLORS.map((c) => <button key={c} className={color === c ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />)}</div></div>
        <label className="field"><span>Team</span>
          <select value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">No team (near Clipy)</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            <option value="__new">+ New team…</option>
          </select>
        </label>
        {team === '__new' && <label className="field"><span>Team name</span><input value={newTeam} onChange={(e) => setNewTeam(e.target.value)} placeholder="E.g. Marketing" /></label>}
        <label className="field"><span>Engine</span>
          <select value={engine} onChange={(e) => setEngine(e.target.value as EngineId)}>
            {engines.map((e) => <option key={e.id} value={e.id} disabled={!e.installed}>{e.name}{e.installed ? '' : ' (not installed)'}</option>)}
          </select>
        </label>
        {err && <div className="hint warn">{err}</div>}
        <p className="hint">Once created, its card opens so you can tune instructions, model, folder and approvals. You can also just ask Clipy: “make me an agent that…”.</p>
      </div>
      <div className="col-foot"><button className="btn primary wide" disabled={!name.trim() || busy} onClick={() => void create()}>Create {name.trim() || 'agent'}</button></div>
    </aside>
  );
}
