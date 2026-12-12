// Página de um projeto: a pasta, o estado do Git, quem trabalha lá e o trabalho recente.
// Um agente está no projeto quando a pasta dele fica dentro da do projeto.
import { useEffect, useMemo, useState } from 'react';
import type { Agent, Project } from '../../../shared/types.ts';
import { isDesktop, pickFolder, revealPath } from '../bridge.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, goTo, openAgent, openProject, sendMessage, setThread, setUi, useStore } from '../store.ts';

const norm = (p: string) => p.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();
export const inProject = (p: Project, folder?: string) => !!folder && (norm(folder) === norm(p.path) || norm(folder).startsWith(norm(p.path) + '/'));
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60_000); return m < 60 ? `${Math.max(1, m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

type Git = { branch: string; changed: number; ahead: number; last: string } | null;

/** Cria um projeto a partir de uma pasta escolhida. */
export async function newProject() {
  const path = await pickFolder();
  if (!path) return;
  try {
    const p = await api<Project>('POST', '/api/projects', { path });
    openProject(p.id);
  } catch (e) { alert(e instanceof Error ? e.message : String(e)); }
}

export function ProjectPage({ project }: { project: Project }) {
  const agents = useStore((s) => s.agents);
  const threads = useStore((s) => s.threads);
  const live = useStore((s) => s.live);
  const mine = useMemo(() => agents.filter((a) => inProject(project, a.cwd)), [agents, project]);
  const others = agents.filter((a) => !a.central && !mine.includes(a));
  const work = useMemo(() => threads.filter((t) => !t.archived && mine.some((a) => a.id === t.agentId)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8), [threads, mine]);
  const [git, setGit] = useState<Git | undefined>(undefined);
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    let off = false;
    setGit(undefined);
    const load = () => api<Git>('GET', `/api/projects/${project.id}/git`).then((g) => { if (!off) setGit(g); }).catch(() => { if (!off) setGit(null); });
    load();
    const t = setInterval(load, 20_000);
    return () => { off = true; clearInterval(t); };
  }, [project.id]);

  const assign = async (a: Agent) => {
    setAdding(false);
    if (!confirm(`Move ${a.name} to work in ${project.path}? ${a.name}'s next conversation starts fresh in that folder.`)) return;
    await api('PATCH', `/api/agents/${a.id}`, { cwd: project.path });
  };

  return (
    <div className="page-wrap proj">
      <header className="proj-head">
        <div className="proj-ttl">
          {renaming ? (
            <form onSubmit={(e) => { e.preventDefault(); const v = (new FormData(e.currentTarget).get('n') as string).trim(); if (v) void api('PATCH', `/api/projects/${project.id}`, { name: v }); setRenaming(false); }}>
              <input name="n" defaultValue={project.name} autoFocus maxLength={60} onBlur={(e) => e.currentTarget.form?.requestSubmit()} onKeyDown={(e) => e.key === 'Escape' && setRenaming(false)} />
            </form>
          ) : <h1 onDoubleClick={() => setRenaming(true)}>{project.name}</h1>}
          <code title={project.path}>{project.path}</code>
        </div>
        <div className="proj-actions">
          {isDesktop && <button className="btn sm" onClick={() => revealPath(project.path)}><Icon name="folder" size={13} />Open folder</button>}
          <button className="btn sm ghost" onClick={() => setRenaming(true)}>Rename</button>
          <button className="btn sm ghost" onClick={() => setConfirmDel(true)}>Remove</button>
        </div>
      </header>
      {confirmDel && (
        <div className="proj-confirm" role="alert">
          <span>Remove “{project.name}” from Clipy? The folder, its files and the agents stay as they are.</span>
          <button className="btn sm" onClick={() => setConfirmDel(false)}>Keep it</button>
          <button className="btn sm danger" onClick={() => { void api('DELETE', `/api/projects/${project.id}`); goTo('today'); }}>Remove</button>
        </div>
      )}

      <div className="proj-git">
        {git === undefined ? <span className="hint">Reading the folder…</span>
          : git === null ? <span className="hint">Not a Git repository. Agents can still work here; Git gives you checkpoints and a diff to review.</span>
          : <>
            <span><Icon name="diff" size={13} /><b>{git.branch}</b></span>
            <span className={git.changed ? 'warn' : ''}>{git.changed ? `${git.changed} changed ${git.changed === 1 ? 'file' : 'files'}` : 'No uncommitted changes'}</span>
            {git.ahead > 0 && <span>{git.ahead} {git.ahead === 1 ? 'commit' : 'commits'} not pushed</span>}
            {git.last && <span className="hint">Last commit: {git.last}</span>}
          </>}
      </div>

      <section className="td-sec">
        <h2>Agents on this project</h2>
        {mine.map((a) => {
          const l = live[a.id];
          return (
            <button key={a.id} className={`td-card link ${l?.pending ? 'ask' : ''}`} onClick={() => openAgent(a.id)}>
              <Face shape={a.shape} color={a.color} size={34} state={l?.state || 'idle'} paused />
              <p><b>{a.name}</b> <span>{a.role}</span>{l?.runningThreads.length ? <> · {l.label || 'working…'}</> : null}</p>
              {l?.pending ? <span className="proj-tag">needs you</span> : null}
            </button>
          );
        })}
        {!mine.length && <p className="td-empty">No agent works in this folder yet.</p>}
        <div className="proj-add">
          {!adding ? (
            <>
              <button className="btn sm" onClick={() => setAdding(true)} disabled={!others.length}><Icon name="plus" size={13} />Add an agent</button>
              <button className="btn sm ghost" onClick={() => setUi({ newAgent: { teamId: null } })}>Create a new one</button>
            </>
          ) : (
            <div className="proj-pick">
              {others.map((a) => <button key={a.id} onClick={() => void assign(a)}><Face shape={a.shape} color={a.color} size={22} paused /><b>{a.name}</b><span>{a.cwd}</span></button>)}
              <button className="btn sm ghost" onClick={() => setAdding(false)}>Cancel</button>
            </div>
          )}
        </div>
      </section>

      {mine.length > 0 && <ProjectAsk project={project} agents={mine} />}

      {work.length > 0 && (
        <section className="td-sec">
          <h2>Recent work</h2>
          {work.map((t) => { const a = agents.find((x) => x.id === t.agentId)!; return (
            <button key={t.id} className="td-row link" onClick={() => { openAgent(a.id); setThread(a.id, t.id); }}>
              <Face shape={a.shape} color={a.color} size={22} paused />
              <span><b>{a.name}</b> · {t.title}</span>
              <time>{ago(t.updatedAt)}</time>
            </button>
          ); })}
        </section>
      )}
    </div>
  );
}

/** Pedir trabalho dentro do projeto: escolhe o agente e escreve. */
function ProjectAsk({ project, agents }: { project: Project; agents: Agent[] }) {
  const [to, setTo] = useState(agents[0].id);
  const [text, setText] = useState('');
  const agent = agents.find((a) => a.id === to) || agents[0];
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    setUi((u) => ({ thread: { ...u.thread, [agent.id]: null } }));
    openAgent(agent.id);
    setUi((u) => ({ thread: { ...u.thread, [agent.id]: null } }));
    await sendMessage(agent.id, t);
  };
  return (
    <div className="td-ask" aria-label={`Ask about ${project.name}`}>
      <select className="proj-to" value={agent.id} onChange={(e) => setTo(e.target.value)} aria-label="Agent" style={{ color: agent.color }}>
        {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <input value={text} placeholder={`What should ${agent.name} do in ${project.name}?`} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void send()} />
      <button className="send-btn" disabled={!text.trim()} onClick={() => void send()} aria-label="Send"><Icon name="arrowUp" size={16} stroke={2.2} /></button>
    </div>
  );
}
