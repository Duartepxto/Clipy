// A página de uma equipa: quem lá está, quem a coordena e o que todos devem saber.
import { useEffect, useState } from 'react';
import { when } from '../agent/SystemPanels.tsx';
import { api, closeFocus, openAgent, setThread, setUi, useStore } from '../store.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Panel, Row, Rows, Sec } from '../ui/kit.tsx';

const TXT: Record<string, string> = { idle: 'free', work: 'working', talk: 'replying', ask: 'needs you', sleep: 'asleep', happy: 'done', stalled: 'stopped' };

export function TeamColumn({ teamId }: { teamId: string }) {
  const team = useStore((s) => s.teams.find((t) => t.id === teamId));
  const agents = useStore((s) => s.agents);
  const threads = useStore((s) => s.threads);
  const live = useStore((s) => s.live);
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(true);
  useEffect(() => { void api<{ text: string }>('GET', `/api/teams/${teamId}/notes`).then((d) => { setText(d.text); setSaved(true); }).catch(() => undefined); }, [teamId]);
  if (!team) return null;
  const members = agents.filter((a) => a.teamId === team.id).sort((a, b) => Number(b.id === team.chiefId) - Number(a.id === team.chiefId));
  const work = threads.filter((t) => !t.archived && t.origin?.kind !== 'routine' && !t.title.startsWith('#') && members.some((m) => m.id === t.agentId)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4);
  const save = async () => { await api('PUT', `/api/teams/${team.id}/notes`, { text }); setSaved(true); };
  return (
    <div className="col-sys" style={{ ['--c' as string]: team.color }}>
      <Panel icon="users" kicker="Team" title={team.name} onClose={closeFocus}
        actions={<button className="btn sm" onClick={() => setUi({ newAgent: { teamId: team.id } })}><Icon name="plus" size={13} />Add agent</button>}>
        <div className="tm-list">
          {members.map((m) => { const l = live[m.id], st = l?.state || 'idle'; return (
            <button key={m.id} className={`tm ${st}`} onClick={() => openAgent(m.id)} style={{ ['--c' as string]: m.color }}>
              <Face shape={m.shape} color={m.color} size={56} state={st} chief={m.id === team.chiefId} />
              <span><b>{m.name}</b><em>{m.id === team.chiefId ? `Chief · ${m.role}` : m.role}</em></span>
              <i>{l?.label || TXT[st]}</i>
            </button>
          ); })}
        </div>
        <Sec label="What everyone here should know" aside={<button className="btn sm ghost" disabled={saved} onClick={() => void save()}>{saved ? 'Saved' : 'Save'}</button>}>
          <textarea className="kp-code team-notes" value={text} spellCheck={false} onChange={(e) => { setText(e.target.value); setSaved(false); }} onBlur={() => { if (!saved) void save(); }} />
        </Sec>
        <Sec label="How they work"><Rows>
          <Row label="Chief" hint="Splits the work and answers to you for it.">
            <select className="kp-select" value={team.chiefId || ''} onChange={(e) => void api('PATCH', `/api/teams/${team.id}`, { chiefId: e.target.value || null })}>
              <option value="">Nobody</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Row>
        </Rows></Sec>
        {work.length > 0 && <Sec label="Recent work"><div className="tm-work">{work.map((t) => { const a = agents.find((x) => x.id === t.agentId)!; return (
          <button key={t.id} onClick={() => { openAgent(a.id); setThread(a.id, t.id); }}><b>{t.title}</b><em>{a.name} · {when(t.updatedAt)}</em></button>
        ); })}</div></Sec>}
      </Panel>
    </div>
  );
}
