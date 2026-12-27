// Página de um projeto: a pasta, o estado do Git, quem trabalha lá e o trabalho recente.
// Um agente está no projeto quando a pasta dele fica dentro da do projeto.
import { useEffect, useMemo, useState } from 'react';
import type { Agent, Project } from '../../../shared/types.ts';
import { isDesktop, isLinkedWorkspace, pickFolder, revealPath } from '../bridge.ts';
import { Servers } from '../agent/Servers.tsx';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, closeFocus, openAgent, openProject, openProjects, sendMessage, setThread, setUi, useStore } from '../store.ts';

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

  /** O Clipy lê a pasta e propõe a equipa num cartão; nada é criado sem aceitares. */
  const suggest = async () => {
    try {
      const r = await api<{ agentId: string; threadId: string }>('POST', `/api/projects/${project.id}/team`);
      openAgent(r.agentId);
      setThread(r.agentId, r.threadId);
    } catch (e) { alert(e instanceof Error ? e.message : String(e)); }
  };
  const assign = async (a: Agent) => {
    setAdding(false);
    if (!confirm(`Move ${a.name} to work in ${project.path}? ${a.name}'s next conversation starts fresh in that folder.`)) return;
    await api('PATCH', `/api/agents/${a.id}`, { cwd: project.path });
  };

  return (
    <div className="proj">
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
          <button className="btn sm danger" onClick={() => { void api('DELETE', `/api/projects/${project.id}`); openProjects(); }}>Remove</button>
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
              {!isLinkedWorkspace && <button className="btn sm ghost" title="Clipy looks at the folder and proposes who should work on it" onClick={() => void suggest()}><Icon name="sparkle" size={13} />Suggest a team</button>}
            </>
          ) : (
            <div className="proj-pick">
              {others.map((a) => <button key={a.id} onClick={() => void assign(a)}><Face shape={a.shape} color={a.color} size={22} paused /><b>{a.name}</b><span>{a.cwd}</span></button>)}
              <button className="btn sm ghost" onClick={() => setAdding(false)}>Cancel</button>
            </div>
          )}
        </div>
      </section>

      {mine.length > 0 && <ProjectAsk project={project} agents={mine} git={!!git} />}

      <Tasks project={project} />

      {!isLinkedWorkspace && <section className="td-sec"><h2>Servers</h2><Servers cwd={project.path} /></section>}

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

/** Pedir trabalho dentro do projeto: escolhe o agente e escreve; num repositório, num ramo próprio. */
function ProjectAsk({ project, agents, git }: { project: Project; agents: Agent[]; git: boolean }) {
  const [to, setTo] = useState(agents[0].id);
  const [text, setText] = useState('');
  const [own, setOwn] = useState(true);
  const [err, setErr] = useState('');
  const agent = agents.find((a) => a.id === to) || agents[0];
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setErr('');
    if (git && own) {
      try {
        const r = await api<{ threadId: string }>('POST', '/api/send', { agentId: agent.id, threadId: null, text: t, task: project.id });
        setText('');
        openAgent(agent.id);
        setThread(agent.id, r.threadId);
      } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
      return;
    }
    setText('');
    setUi((u) => ({ thread: { ...u.thread, [agent.id]: null } }));
    openAgent(agent.id);
    setUi((u) => ({ thread: { ...u.thread, [agent.id]: null } }));
    await sendMessage(agent.id, t);
  };
  return (
    <div className="proj-askwrap">
      <div className="td-ask" aria-label={`Ask about ${project.name}`}>
        <select className="proj-to" value={agent.id} onChange={(e) => setTo(e.target.value)} aria-label="Agent" style={{ color: agent.color }}>
          {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <input value={text} placeholder={`What should ${agent.name} do in ${project.name}?`} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void send()} />
        <button className="send-btn" disabled={!text.trim()} onClick={() => void send()} aria-label="Send"><Icon name="arrowUp" size={16} stroke={2.2} /></button>
      </div>
      {git && (
        <label className="proj-own">
          <input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} />
          <span><b>On its own branch</b> — {agent.name} works in a separate copy; you review and merge when it’s done.</span>
        </label>
      )}
      {err && <p className="hint warn">{err}</p>}
    </div>
  );
}

type TaskStatus = { files: { path: string; status: string }[]; commits: number; exists: boolean };

/** Tarefas em ramo próprio: o que mudou, rever o diff, juntar ou descartar. */
function Tasks({ project }: { project: Project }) {
  const threads = useStore((s) => s.threads);
  const agents = useStore((s) => s.agents);
  const live = useStore((s) => s.live);
  const tasks = threads.filter((t) => t.worktree?.projectId === project.id && !t.worktree.closed).sort((a, b) => b.updatedAt - a.updatedAt);
  if (!tasks.length) return null;
  return (
    <section className="td-sec">
      <h2>On their own branch</h2>
      {tasks.map((t) => {
        const a = agents.find((x) => x.id === t.agentId);
        return a ? <TaskRow key={t.id} threadId={t.id} title={t.title} branch={t.worktree!.branch} into={t.worktree!.into} agent={a} running={!!live[a.id]?.runningThreads.includes(t.id)} updatedAt={t.updatedAt} /> : null;
      })}
    </section>
  );
}

function TaskRow({ threadId, title, branch, into, agent, running, updatedAt }: { threadId: string; title: string; branch: string; into: string; agent: Agent; running: boolean; updatedAt: number }) {
  const [st, setSt] = useState<TaskStatus | null>(null);
  const [diff, setDiff] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [confirmDrop, setConfirmDrop] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let off = false;
    void api<TaskStatus>('GET', `/api/threads/${threadId}/task`).then((r) => { if (!off) setSt(r); }).catch(() => undefined);
    return () => { off = true; };
  }, [threadId, updatedAt, running]);
  const merge = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await api<{ merged: boolean; conflicts?: string[] }>('POST', `/api/threads/${threadId}/task/merge`);
      if (!r.merged) setMsg(`Not merged: ${r.conflicts?.join(', ')} changed in ${into} too. Ask ${agent.name} to update the branch, or merge by hand.`);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const discard = async () => {
    setBusy(true);
    try { await api('POST', `/api/threads/${threadId}/task/discard`); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); setConfirmDrop(false); }
  };
  const n = st?.files.length ?? 0;
  return (
    <div className="task">
      <div className="task-top">
        <Face shape={agent.shape} color={agent.color} size={30} state={running ? 'work' : 'idle'} paused />
        <button className="task-t" onClick={() => { openAgent(agent.id); setThread(agent.id, threadId); }}>
          <b>{title}</b>
          <span><code>{branch}</code> · {running ? `${agent.name} is working…` : st ? (n ? `${n} ${n === 1 ? 'file' : 'files'} changed` : 'no changes yet') : '…'}</span>
        </button>
        <button className="btn sm" disabled={!n} onClick={() => (diff === null ? void api<{ diff: string }>('GET', `/api/threads/${threadId}/task/diff`).then((r) => setDiff(r.diff)) : setDiff(null))}>{diff === null ? 'Review' : 'Hide'}</button>
        <button className="btn sm primary" disabled={!n || running || busy} onClick={() => void merge()} title={`Merge into ${into}`}>Merge</button>
        <button className="icon-btn" title="Discard this branch" disabled={running || busy} onClick={() => setConfirmDrop(true)}><Icon name="trash" size={14} /></button>
      </div>
      {confirmDrop && (
        <div className="proj-confirm" role="alert">
          <span>Discard “{title}”? The branch and its {n} changed {n === 1 ? 'file' : 'files'} are deleted; {into} stays as it is.</span>
          <button className="btn sm" onClick={() => setConfirmDrop(false)}>Keep it</button>
          <button className="btn sm danger" onClick={() => void discard()}>Discard</button>
        </div>
      )}
      {msg && <p className="hint warn">{msg}</p>}
      {diff !== null && (
        <pre className="task-diff">{diff.split('\n').map((l, i) => (
          <span key={i} className={l.startsWith('+++') || l.startsWith('---') ? 'h' : l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : l.startsWith('@@') ? 'hunk' : l.startsWith('diff ') ? 'file' : ''}>{l}{'\n'}</span>
        ))}</pre>
      )}
    </div>
  );
}

/** A coluna de projetos, por cima do mapa: a lista, ou um projeto aberto. */
export function ProjectsColumn() {
  const projects = useStore((s) => s.projects);
  const openId = useStore((s) => s.ui.project);
  const open = projects.find((p) => p.id === openId);
  return (
    <aside className="column proj-col" aria-label="Projects">
      <header className="proj-bar">
        {open ? <button className="kp-back" onClick={() => openProjects()}><Icon name="back" size={13} />Projects</button> : <b>Projects</b>}
        <span className="grow" />
        {!open && <button className="btn sm" onClick={() => void newProject()}><Icon name="plus" size={13} />Add a folder</button>}
        <button className="icon-btn" aria-label="Close" title="Close (Esc)" onClick={closeFocus}><Icon name="x" size={15} /></button>
      </header>
      <div className="col-body proj-body">
        {open ? <ProjectPage project={open} /> : (
          <div className="proj-list">
            {projects.map((p) => (
              <button key={p.id} className="td-card link" onClick={() => openProject(p.id)}>
                <span className="proj-ic"><Icon name="folder" size={16} /></span>
                <p><b>{p.name}</b><br /><span>{p.path}</span></p>
                <Icon name="chevron" size={14} />
              </button>
            ))}
            {!projects.length && <p className="td-empty">A project is a folder (or Git repo) your agents work in. Add one to see its branch, who works there, and to give tasks their own branch.</p>}
          </div>
        )}
      </div>
    </aside>
  );
}
