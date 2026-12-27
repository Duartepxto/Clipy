// Painéis dos sistemas do agente, todos com o mesmo kit (ui/kit.tsx): Perfil, Engine,
// Computador, Browser, Apps, Aprovações, Rotinas, Memória e Atividade.
import { useEffect, useMemo, useState } from 'react';
import { creditRates, catalogModel, selectedEffort } from '../../../shared/codex.ts';
import type { Agent, ApprovalLevel, Effort, Item as ChatItem, McpServer, Routine, Shape } from '../../../shared/types.ts';
import { BrowserView } from './BrowserView.tsx';
import { AppCatalog } from './AppCatalog.tsx';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Confirm, Empty, Field, Item, Panel, Pills, Row, Rows, Sec, Switch, Tiles, Toggle } from '../ui/kit.tsx';
import { isDesktop, isLinkedWorkspace, pickFolder, revealPath } from '../bridge.ts';
import { LoginsList, SkillsList, ToolsList } from './Skills.tsx';
import { api, closeFocus, openAgent, setThread, setUi, showArtifact, useStore } from '../store.ts';

const patch = (a: Agent, p: Partial<Agent>) => api('PATCH', `/api/agents/${a.id}`, p);
type Act = { threadId: string; item: ChatItem };
function useActivity(agent: Agent) {
  const [list, setList] = useState<Act[] | null>(null);
  const items = useStore((s) => s.items);
  const running = useStore((s) => s.live[agent.id]?.runningThreads.length || 0);
  useEffect(() => { void api<Act[]>('GET', `/api/agents/${agent.id}/activity`).then(setList).catch(() => setList([])); }, [agent.id, running, items]);
  return list;
}
export const when = (t: number) => {
  const s = (Date.now() - t) / 1000;
  return s < 60 ? 'now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : s < 172800 ? 'yesterday' : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
const openThread = (agent: Agent, tid: string) => { setThread(agent.id, tid); setUi({ panel: null, chatOpen: true }); };

/** Texto que só grava quando sai do campo (ou Enter). */
function Text({ value, onSave, placeholder, area, mono }: { value: string; onSave: (v: string) => void; placeholder?: string; area?: boolean; mono?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const done = () => { if (v !== value) onSave(area ? v : v.trim()); };
  return area
    ? <textarea className={mono ? 'mono' : ''} value={v} placeholder={placeholder} rows={5} onChange={(e) => setV(e.target.value)} onBlur={done} />
    : <input className={mono ? 'mono' : ''} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setV(value); (e.target as HTMLInputElement).blur(); } }} />;
}

// ── Perfil ──
const SHAPES: { id: Shape; name: string }[] = [
  { id: 'laptop', name: 'laptop' }, { id: 'braces', name: 'braces' }, { id: 'lens', name: 'magnifier' }, { id: 'globe', name: 'globe' },
  { id: 'book', name: 'book' }, { id: 'doc', name: 'document' }, { id: 'mail', name: 'letter' }, { id: 'clip', name: 'clip' },
];
const COLORS = ['#ff8a5c', '#7db4ff', '#7cf0c8', '#c6e86b', '#ff8a94', '#ffb04d', '#b9a6ff', '#f1e7d0'];

function ProfileForm({ agent }: { agent: Agent }) {
  const teams = useStore((s) => s.teams);
  const [del, setDel] = useState(false);
  const team = teams.find((t) => t.id === agent.teamId);
  const isChief = !!team && team.chiefId === agent.id;
  const bytes = new TextEncoder().encode(agent.instructions || '').length;
  return (
    <>
      <div className="kp-split">
        <Field label="Name"><Text value={agent.name} onSave={(name) => name && void patch(agent, { name })} /></Field>
        <Field label="Role"><Text value={agent.role} placeholder="what they do" onSave={(role) => void patch(agent, { role })} /></Field>
      </div>
      <Field label="Personality"><Text value={agent.tagline} placeholder="one line about who they are" onSave={(tagline) => void patch(agent, { tagline })} /></Field>
      {!agent.central && (
        <Sec label="Team">
          <Rows>
            <Row label="Team">
              <select className="kp-select" value={agent.teamId || ''} onChange={(e) => void patch(agent, { teamId: e.target.value || null })}>
                <option value="">no team</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Row>
            {team && <Toggle label="Team chief" hint={isChief ? 'Teammates report to them; they report to you.' : 'Coordinates the team and answers to you for it.'} on={isChief} onChange={(v) => void api('PATCH', `/api/teams/${team.id}`, { chiefId: v ? agent.id : null })} />}
          </Rows>
        </Sec>
      )}
      {!agent.central && (
        <Sec label="Look">
          <div className="kp-shapes">{SHAPES.map((s) => (
            <button key={s.id} className={agent.shape === s.id ? 'on' : ''} onClick={() => void patch(agent, { shape: s.id })} title={s.name} aria-label={s.name}>
              <Face shape={s.id} color={agent.color} size={40} paused />
            </button>
          ))}</div>
          <div className="kp-colors">{COLORS.map((c) => (
            <button key={c} className={agent.color === c ? 'on' : ''} style={{ background: c }} onClick={() => void patch(agent, { color: c })} aria-label={`Colour ${c}`} />
          ))}</div>
        </Sec>
      )}
      <Sec label="Standing instructions" aside={<span className="kp-mono" style={{ color: 'var(--c-text-4)' }}>{bytes.toLocaleString()} / 24 000 bytes</span>}>
        <div className="kp-field"><Text area value={agent.instructions} placeholder="E.g. Always use TypeScript. Run the tests before you finish." onSave={(instructions) => void patch(agent, { instructions })} /></div>
      </Sec>
      {!agent.central && (
        del ? <Confirm text={`Delete ${agent.name}? They leave the map; their conversations and folder stay on disk.`} yes="Delete" onNo={() => setDel(false)} onYes={() => { void api('DELETE', `/api/agents/${agent.id}`); closeFocus(); }} />
          : <button className="kp-danger" onClick={() => setDel(true)}><Icon name="trash" size={13} />Delete {agent.name}</button>
      )}
    </>
  );
}

export const ProfileTabsPanel = ({ agent }: { agent: Agent }) => (
  <Panel icon="users" kicker="Profile" title={agent.role || agent.name} tabs={[
    { id: 'sheet', label: 'Details', render: () => <Panel icon="users" kicker="" title=""><ProfileForm agent={agent} /></Panel> },
    { id: 'voice', label: 'Voice', render: () => <VoicePanel agent={agent} /> },
    { id: 'hist', label: 'History', render: () => <HistoryPanel agent={agent} /> },
  ]} />
);

// ── Engine ──
const EFFORT = [{ id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }, { id: 'xhigh', label: 'Extra high' }, { id: 'max', label: 'Max' }] as { id: Effort; label: string }[];
export function EnginePanel({ agent }: { agent: Agent }) {
  const engines = useStore((s) => s.engines);
  const eng = engines.find((e) => e.id === agent.engine);
  const [q, setQ] = useState('');
  const models = (eng?.models || []).filter((m) => (m.id + m.name).toLowerCase().includes(q.toLowerCase())).slice(0, 80);
  const selected = catalogModel(eng, agent.model);
  const sessionWindow = useStore(s => s.threads.filter(t => t.agentId === agent.id && t.codexContext?.model === selected?.id && t.codexContext)
    .sort((a, b) => b.updatedAt - a.updatedAt)[0]?.codexContext?.size);
  const rates = creditRates(selected?.id || '');
  const efforts = agent.engine === 'codex' ? (selected?.efforts || []).map(id => ({ id, label: id === 'xhigh' ? 'Extra high' : id[0].toUpperCase() + id.slice(1) })) : EFFORT;
  const model = eng?.models.find((m) => m.id === agent.model)?.name || agent.model;
  return (
    <Panel icon="cpu" kicker="Engine" title={`${eng?.name || agent.engine} · ${model}`} desc="New conversations use this; a reply already under way finishes with the model it started with.">
      <Sec label="Engine">
        <Tiles value={agent.engine} onChange={(v) => void patch(agent, { engine: v as Agent['engine'], model: 'default' })}
          options={engines.map((e) => ({ id: e.id, label: e.name, icon: 'cpu' as IconName, sub: !e.installed ? 'not installed' : e.signedIn === false ? 'signed out' : `v${e.version}` }))} />
        {eng?.signInHint && eng.signedIn === false && <p className="kp-note warn">{eng.signInHint}</p>}
      </Sec>
      <Sec label="Model">
        {(eng?.models.length || 0) > 8 && <input className="kp-input" placeholder="Search models…" value={q} onChange={(e) => setQ(e.target.value)} />}
        <div className="kp-list">
          {models.map((m) => <Item key={m.id} title={m.name} meta={m.desc || (m.id !== m.name ? m.id : undefined)} right={agent.model === m.id ? <Icon name="check" size={14} /> : undefined} onClick={() => void patch(agent, { model: m.id })} />)}
          {!models.length && <Empty icon="search">No model with that name.</Empty>}
        </div>
      </Sec>
      {agent.engine === 'codex' && <Sec label="Context">
        <p>Last measured Codex session window: {sessionWindow ? sessionWindow.toLocaleString() + ' tokens' : 'Unavailable'}</p>
        <p>API specifications: {['gpt-6.2-sol', 'gpt-6.2-astra'].includes(selected?.id || '') ? '1,050,000 context / 922,000 input / 128,000 output' : 'Unavailable'}</p>
        <p>Standard credits per million tokens (input / cached / output): {rates?.join(' / ') || 'Unavailable'}</p>
        {eng?.models.length === 1 && <p>Model catalog unavailable.</p>}
      </Sec>}
      <Sec label="Effort">
        <Pills value={(agent.engine === 'codex' ? selectedEffort(agent.effort, selected) : agent.effort) || agent.effort} options={efforts} onChange={(v) => void patch(agent, { effort: v })} />
        {!efforts.length && <p>Effort information unavailable.</p>}
        <p>More effort thinks longer before answering and uses more of your plan.</p>
      </Sec>
      <Sec label="Daily budget">
        <Rows>
          <Row label="Limit per day (US$)" hint="When reached, new messages wait in the queue until tomorrow. Empty: no limit.">
            <input className="kp-input" style={{ width: 90 }} type="number" min={0} step={0.5} inputMode="decimal" aria-label="Daily budget in US dollars"
              defaultValue={agent.dailyBudgetUsd ?? ''} key={agent.id + (agent.dailyBudgetUsd ?? '')}
              onBlur={(e) => { const v = e.currentTarget.value.trim(); if (String(agent.dailyBudgetUsd ?? '') !== v) void patch(agent, { dailyBudgetUsd: v ? Number(v) : 0 }); }} />
          </Row>
        </Rows>
      </Sec>
    </Panel>
  );
}

// ── Computador ──
export function ComputerPanel({ agent }: { agent: Agent }) {
  const live = useStore((s) => s.live[agent.id]);
  const act = useActivity(agent);
  const cmds = (act || []).filter((a) => a.item.kind === 'tool' && a.item.category === 'run').reverse().slice(0, 6);
  return (
    <Panel icon="screen" kicker="Computer" title="This computer" desc={`${agent.name} works here, only inside their own folder unless you allow more.`}>
      <Rows>
        <Row label="Folder" hint={<span className="kp-mono">{agent.cwd}</span>}>
          <button className="btn sm" onClick={async () => { const p = await pickFolder(agent.cwd); if (p) await patch(agent, { cwd: p }); }}>Change…</button>
          {isDesktop && <button className="btn sm ghost" onClick={() => revealPath(agent.cwd)}>Open</button>}
        </Row>
        <Toggle label="Can use the web" hint="Search and open pages." on={agent.web !== false} onChange={(v) => void patch(agent, { web: v })} />
        <Row label="Screen" hint={live?.runningThreads.length ? 'Working right now.' : 'A picture of this computer’s screen.'}>
          <button className="btn sm" onClick={async () => { const art = await api<{ id: string }>('POST', `/api/agents/${agent.id}/screen`); showArtifact(art.id); }}>View screen</button>
        </Row>
      </Rows>
      <Sec label="Latest commands" aside={cmds.length ? <button className="kp-link" onClick={() => setUi({ panel: 'term' })}>See all</button> : undefined}>
        {!cmds.length && <p>No commands run yet.</p>}
        <div className="kp-list">{cmds.map(({ threadId, item }) => item.kind === 'tool' && (
          <Item key={item.id} tone={item.status === 'error' ? 'bad' : undefined} icon={<Icon name="terminal" size={14} />} title={<span className="kp-mono">{cmdOf(item)}</span>} right={when(item.ts)} onClick={() => openThread(agent, threadId)} />
        ))}</div>
      </Sec>
    </Panel>
  );
}
const cmdOf = (item: ChatItem) => { if (item.kind !== 'tool') return ''; try { return JSON.parse(item.input || '{}').command || item.title; } catch { return item.title; } };

// ── Comandos que correu (ferramenta viva) ──
export function CommandsList({ agent }: { agent: Agent }) {
  const act = useActivity(agent);
  const cmds = (act || []).filter((a) => a.item.kind === 'tool' && a.item.category === 'run').reverse();
  return (
    <div className="kp-list">
      {act && !cmds.length && <Empty icon="terminal">No commands run yet.</Empty>}
      {cmds.map(({ threadId, item }) => item.kind === 'tool' && (
        <Item key={item.id} tone={item.status === 'error' ? 'bad' : undefined} icon={<Icon name="terminal" size={14} />} title={<span className="kp-mono">{cmdOf(item)}</span>} right={when(item.ts)} onClick={() => openThread(agent, threadId)} />
      ))}
    </div>
  );
}

// ── Browser (ferramenta viva) ──
export function BrowserPanel({ agent }: { agent: Agent }) {
  const on = agent.web !== false;
  return (
    <Panel icon="globe" kicker="" title="Browser" fill={on}
      actions={<Switch on={on} onChange={(v) => void patch(agent, { web: v })} label="Use the web" />}>
      {on ? <BrowserView key={agent.id} agentId={agent.id} agentName={agent.name} /> : <Empty icon="globe">Enable web access to open this agent’s browser.</Empty>}
    </Panel>
  );
}

// ── Apps e skills ──
export function AppsList({ agent }: { agent?: Agent }) {
  const shared = useStore((s) => s.settings.sharedMcpServers) || [];
  const list = agent ? agent.mcpServers || [] : shared;
  const [error, setError] = useState('');
  const [form, setForm] = useState<{ name: string; kind: 'stdio' | 'http'; cmd: string; url: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const save = async (next: McpServer[]) => {
    try {
      if (agent) await patch(agent, { mcpServers: next });
      else await api('PATCH', '/api/settings', { sharedMcpServers: next });
      setError('');
      return true;
    } catch (err) { setError((err as Error).message); return false; }
  };
  const add = async () => {
    if (!form?.name.trim()) return;
    const name = form.name.trim().replace(/[^\w-]/g, '-');
    const s: McpServer = form.kind === 'http'
      ? { name, type: 'http', url: form.url.trim() }
      : { name, type: 'stdio', command: form.cmd.trim().split(/\s+/)[0], args: form.cmd.trim().split(/\s+/).slice(1) };
    if (await save([...list.filter((x) => x.name !== name), s])) setForm(null);
  };
  return (
    <Panel icon="sliders" kicker="" title={agent ? "" : ""} actions={!form && !adding && <button className="btn sm" onClick={() => setAdding(true)}><Icon name="plus" size={13} />Add app</button>}>
      {adding && !form && (
        <Sec label="Add an app" aside={<button className="btn sm ghost" onClick={() => setAdding(false)}>Cancel</button>}>
          <AppCatalog taken={list.map((x) => x.name)} onAdd={async (srv) => { const ok = await save([...list.filter((x) => x.name !== srv.name), srv]); if (ok) setAdding(false); return ok; }}
            onCustom={() => { setAdding(false); setForm({ name: '', kind: 'stdio', cmd: '', url: '' }); }} />
        </Sec>
      )}
      {form && (
        <Sec label="New app">
          <Field label="Name"><input value={form.name} placeholder="github" onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Pills value={form.kind} options={[{ id: 'stdio', label: 'Local command' }, { id: 'http', label: 'Address (HTTP)' }]} onChange={(kind) => setForm({ ...form, kind })} />
          {form.kind === 'stdio'
            ? <Field label="Command"><input className="mono" placeholder="npx -y @modelcontextprotocol/server-github" value={form.cmd} onChange={(e) => setForm({ ...form, cmd: e.target.value })} /></Field>
            : <Field label="Address"><input className="mono" placeholder="https://example.com/mcp" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} /></Field>}
          <div className="kp-actions"><button className="btn sm ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn sm primary" onClick={() => void add()}>Add</button></div>
        </Sec>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="kp-list">
        <Item icon={<Icon name="sparkle" size={14} />} title="Clipy" meta={`show you things, status on the map, ask teammates for help${agent?.central ? ', propose teams' : ''}`} right="always" />
        {agent && shared.filter((s) => !list.some((local) => local.name === s.name)).map((s) => <Item key={s.name} icon={<Icon name="sliders" size={14} />} title={s.name} meta="Shared tool" />)}
        {list.map((s) => (
          <Item key={s.name} icon={<Icon name={s.type === 'http' ? 'globe' : 'terminal'} size={14} />} title={s.name} meta={<span className="kp-mono">{s.type === 'http' ? s.url : [s.command, ...s.args].join(' ')}</span>}
            right={<button className="icon-btn" title="Remove" onClick={() => void save(list.filter((x) => x.name !== s.name))}><Icon name="trash" size={14} /></button>} />
        ))}
      </div>
      <p className="kp-note">They run on your computer: only add apps you trust. They apply from the next conversation.</p>
    </Panel>
  );
}
export const AppsTabsPanel = ({ agent }: { agent: Agent }) => {
  const n = (agent.mcpServers || []).length;
  return (
    <Panel icon="sliders" kicker="Apps" title={n ? `${n} ${n === 1 ? 'app' : 'apps'} connected` : 'Only Clipy’s tools'} desc="Give the agent your email, calendar or any other tool." tabs={[
      { id: 'apps', label: 'Apps', render: () => <AppsList agent={agent} /> },
      { id: 'skills', label: 'Skills', render: () => <SkillsList agent={agent} /> },
      { id: 'tools', label: 'Tools', render: () => <ToolsList agent={agent} /> },
      ...(isLinkedWorkspace ? [] : [{ id: 'logins', label: 'Sign-ins', render: () => <LoginsList agent={agent} /> }]),
    ]} />
  );
};

// ── Aprovações ──
const LEVELS: { id: ApprovalLevel; label: string; icon: IconName; long: string; tone?: 'danger' }[] = [
  { id: 'ask', label: 'Asks first', icon: 'shieldCheck', long: 'Asks you before editing files or running commands.' },
  { id: 'edits', label: 'Edits alone', icon: 'shieldPen', long: 'Edits in their folder without asking; asks before running commands.' },
  { id: 'auto', label: 'Autonomous', icon: 'wand', long: 'Works on its own. Clipy still asks you before paying, publishing, rewriting history, installing software or reaching your passwords, and blocks commands that would wipe the computer.', tone: 'danger' },
];
export function ApprovalsPanel({ agent }: { agent: Agent }) {
  const act = useActivity(agent);
  const reqs = (act || []).filter((a) => a.item.kind === 'approval').reverse().slice(0, 30);
  const lvl = LEVELS.find((l) => l.id === agent.approvals) || LEVELS[0];
  const allow = agent.alwaysAllow || [];
  return (
    <Panel icon="shield" kicker="Approvals" title={lvl.label}>
      <Sec label="Level">
        <Tiles value={agent.approvals} options={LEVELS} onChange={(v) => void patch(agent, { approvals: v })} />
        <p>{lvl.long}</p>
      </Sec>
      <Rows>
        <Toggle label="Ask before talking to teammates" on={!!agent.askPeers} onChange={(v) => void patch(agent, { askPeers: v })} />
        <Row label="Tools you said “always” to">{allow.length ? `${allow.length}` : 'None yet'}</Row>
      </Rows>
      {!!allow.length && (
        <Sec label="Tap to revoke">
          <div className="kp-chips">{allow.map((t) => <button key={t} className="kp-chip" onClick={() => void patch(agent, { alwaysAllow: allow.filter((x) => x !== t) })}>{t}<Icon name="x" size={11} /></button>)}</div>
        </Sec>
      )}
      <Sec label="Recent requests">
        {act && !reqs.length && <p>Nothing asked yet.</p>}
        <div className="kp-list">{reqs.map(({ threadId, item }) => item.kind === 'approval' && (
          <Item key={item.id} tone={item.status === 'pending' ? 'warn' : item.status === 'denied' ? 'bad' : 'good'}
            icon={<Icon name={item.status === 'denied' ? 'x' : item.status === 'pending' ? 'clock' : 'check'} size={14} />}
            title={item.title} meta={{ pending: 'waiting for you', allowed: item.always ? 'always allowed' : 'allowed', denied: 'denied', expired: 'expired' }[item.status]} right={when(item.ts)} onClick={() => openThread(agent, threadId)} />
        ))}</div>
      </Sec>
    </Panel>
  );
}

// ── Memória ──
export function MemoryPanel({ agent }: { agent: Agent }) {
  const [data, setData] = useState<{ file: string; text: string } | null>(null);
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(true);
  useEffect(() => { void api<{ file: string; text: string }>('GET', `/api/agents/${agent.id}/memory`).then((d) => { setData(d); setText(d.text); setSaved(true); }); }, [agent.id, agent.engine, agent.cwd]);
  const save = async () => { await api('PUT', `/api/agents/${agent.id}/memory`, { text }); setSaved(true); };
  const lines = text.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#')).length;
  const file = data?.file.split(/[\\/]/).pop() || 'MEMORY.md';
  return (
    <Panel icon="read" kicker="Memory" title={lines ? `${lines} ${lines === 1 ? 'note' : 'notes'}` : 'Nothing saved yet'}
      desc={agent.memory === false
        ? `Memory is off for ${agent.name}: ${file} isn’t read. Turn it on in the profile.`
        : `${file} goes into every conversation; ${agent.name} keeps it up to date, with details in memory/ and summaries of long conversations in memory/conversations/.`}
      actions={<button className="btn sm primary" disabled={saved} onClick={() => void save()}>{saved ? 'Saved' : 'Save'}</button>}>
      <textarea className="kp-code" value={text} spellCheck={false} placeholder={`# What ${agent.name} should always know\n\n- Facts about the project\n- Your preferences\n- Decisions already made`}
        onChange={(e) => { setText(e.target.value); setSaved(false); }} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); void save(); } }} />
    </Panel>
  );
}

// ── Rotinas ──
export const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export function nextRunAt(r: Routine): number | null {
  if (!r.enabled) return null;
  const t = Date.now();
  if (r.schedule.kind === 'hook') return null;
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
function HookUrl({ id }: { id: string }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [copied, setCopied] = useState('');
  useEffect(() => { void api<{ urls: string[] }>('GET', `/api/routines/${id}/hook`).then((r) => setUrls(r.urls)).catch(() => undefined); }, [id]);
  return <>{urls.map((u) => (
    <span key={u} className="hook-url"><code title={u}>{u}</code><button className="icon-btn" title={copied === u ? 'Copied' : 'Copy the address'} onClick={() => { void navigator.clipboard.writeText(u); setCopied(u); setTimeout(() => setCopied(''), 1500); }}><Icon name={copied === u ? 'check' : 'copy'} size={13} /></button></span>
  ))}<span className="kp-note">Send a POST. The first address works on this computer; the others need phone access on and the same network or Tailscale.</span></>;
}
export function RoutinesPanel({ agent }: { agent: Agent }) {
  const routines = useStore((s) => s.routines.filter((r) => r.agentId === agent.id));
  const [draft, setDraft] = useState<{ title: string; prompt: string; kind: 'daily' | 'interval' | 'once' | 'hook'; time: string; minutes: number; days: number[]; at: string } | null>(null);
  const save = async () => {
    if (!draft?.prompt.trim()) return;
    await api('POST', '/api/routines', {
      agentId: agent.id, title: draft.title || draft.prompt.slice(0, 40), prompt: draft.prompt,
      schedule: draft.kind === 'daily' ? { kind: 'daily', time: draft.time, days: draft.days } : draft.kind === 'hook' ? { kind: 'hook' } : draft.kind === 'once' ? { kind: 'once', at: new Date(draft.at).getTime() || Date.now() + 3_600_000 } : { kind: 'interval', minutes: draft.minutes },
    });
    setDraft(null);
  };
  const on = routines.filter((r) => r.enabled).length;
  return (
    <Panel icon="clock" kicker="Routines" title={routines.length ? `${on} of ${routines.length} on` : 'No routines'}
      desc={`Work ${agent.name} does on their own, on a schedule. Each run starts a new conversation.`}
      actions={!draft && <button className="btn sm" onClick={() => setDraft({ title: '', prompt: '', kind: 'daily', time: '09:00', minutes: 60, days: [1, 2, 3, 4, 5], at: new Date(Date.now() + 3_600_000).toISOString().slice(0, 16) })}><Icon name="plus" size={13} />New routine</button>}>
      {draft && (
        <Sec label="New routine">
          <Field label="Name"><input value={draft.title} placeholder="Morning summary" onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
          <Field label="What it does"><textarea rows={3} value={draft.prompt} placeholder={`What ${agent.name} should do…`} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} /></Field>
          <Pills value={draft.kind} options={[{ id: 'daily', label: 'Every day' }, { id: 'interval', label: 'Every so often' }, { id: 'once', label: 'Once' }, ...(isLinkedWorkspace ? [] : [{ id: 'hook' as const, label: 'When called' }])]} onChange={(kind) => setDraft({ ...draft, kind })} />
          {draft.kind === 'hook' && <p>You get a secret address. When another program calls it (GitHub, a form, a script), {agent.name} does this with what was sent.</p>}
          {draft.kind === 'once' && <Field label="When"><input type="datetime-local" value={draft.at} onChange={(e) => setDraft({ ...draft, at: e.target.value })} /></Field>}
          {draft.kind === 'interval' && <Field label="Every (minutes)"><input type="number" min={5} step={5} value={draft.minutes} onChange={(e) => setDraft({ ...draft, minutes: Number(e.target.value) })} /></Field>}
          {draft.kind === 'daily' && (
            <div className="kp-split">
              <Field label="Time"><input type="time" value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })} /></Field>
              <Field label="Days"><div className="kp-days">{DAYS.map((d, i) => <button key={i} className={draft.days.includes(i) ? 'on' : ''} onClick={() => setDraft({ ...draft, days: draft.days.includes(i) ? draft.days.filter((x) => x !== i) : [...draft.days, i] })}>{d}</button>)}</div></Field>
            </div>
          )}
          <div className="kp-actions"><button className="btn sm ghost" onClick={() => setDraft(null)}>Cancel</button><button className="btn sm primary" onClick={() => void save()}>Save</button></div>
        </Sec>
      )}
      {!routines.length && !draft && <Empty icon="clock">For example: “every morning, summarise my email” or “every hour, check the site is up”.</Empty>}
      {!!routines.length && (
        <Rows>{routines.map((r) => {
          const w = r.schedule.kind === 'hook' ? 'when its address is called' : r.schedule.kind === 'once' ? `once · ${new Date(r.schedule.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
            : r.schedule.kind === 'daily' ? `${r.schedule.days && r.schedule.days.length < 7 ? r.schedule.days.map((d) => DAYS[d]).join(' ') : 'every day'} at ${r.schedule.time}` : `every ${r.schedule.minutes} min`;
          const next = nextRunAt(r);
          return (
            <Row key={r.id} label={r.title} hint={<>{`${w}${next ? ` · next ${new Date(next).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}${r.lastRunAt ? '' : ' · not run yet'}`}{r.schedule.kind === 'hook' && r.schedule.key && <HookUrl id={r.id} />}</>}>
              <button className="btn sm ghost" onClick={() => void api('POST', `/api/routines/${r.id}/run`)}>Run</button>
              <Switch on={r.enabled} onChange={(v) => void api('PATCH', `/api/routines/${r.id}`, { enabled: v })} label="On" />
              <button className="icon-btn" title="Delete" onClick={() => void api('DELETE', `/api/routines/${r.id}`)}><Icon name="trash" size={14} /></button>
            </Row>
          );
        })}</Rows>
      )}
    </Panel>
  );
}

// ── Voz ──
export function VoicePanel({ agent }: { agent: Agent }) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (typeof speechSynthesis === 'undefined') return;
    const load = () => setVoices(speechSynthesis.getVoices());
    load();
    speechSynthesis.addEventListener('voiceschanged', load);
    return () => speechSynthesis.removeEventListener('voiceschanged', load);
  }, []);
  const test = (name?: string) => {
    const u = new SpeechSynthesisUtterance(`Hi, I’m ${agent.name}. ${agent.tagline || ''}`);
    const v = voices.find((x) => x.name === (name ?? agent.voice));
    if (v) { u.voice = v; u.lang = v.lang; }
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  };
  const sorted = [...voices].sort((a, b) => Number(b.lang.startsWith('en')) - Number(a.lang.startsWith('en')) || a.name.localeCompare(b.name));
  return (
    <Panel icon="mic" kicker="" title="">
      <Rows><Toggle label="Read replies aloud" hint="Your system’s voices; nothing leaves the computer." on={!!agent.speak} onChange={(v) => void patch(agent, { speak: v })} /></Rows>
      <Sec label="Voice">
        {!sorted.length && <p>This system has no voices available.</p>}
        <div className="kp-list">{sorted.map((v) => (
          <Item key={v.name} title={v.name} meta={v.lang} onClick={() => void patch(agent, { voice: v.name })}
            right={<>{agent.voice === v.name && <Icon name="check" size={14} />}<span role="button" tabIndex={0} className="icon-btn" title="Listen" onClick={(e) => { e.stopPropagation(); test(v.name); }}><Icon name="play" size={12} /></span></>} />
        ))}</div>
      </Sec>
    </Panel>
  );
}

// ── Histórico de alterações, com desfazer ──
const LABEL: Record<string, string> = {
  name: 'name', role: 'role', tagline: 'personality', shape: 'shape', color: 'colour', teamId: 'team', engine: 'engine', model: 'model', effort: 'effort',
  cwd: 'folder', instructions: 'instructions', approvals: 'approvals', voice: 'voice', speak: 'read aloud', web: 'web', mcpServers: 'apps', askPeers: 'ask before talking to teammates',
  alwaysAllow: 'always allowed', memory: 'memory',
};
const show = (v: unknown) => { const t = typeof v === 'string' ? v : JSON.stringify(v); return t === undefined || t === 'null' ? '—' : t.length > 38 ? t.slice(0, 37) + '…' : t; };
export function HistoryPanel({ agent }: { agent: Agent }) {
  const [list, setList] = useState<{ id: string; ts: number; text: string; prev?: Record<string, unknown>; next?: Record<string, unknown> }[] | null>(null);
  const reload = () => api<typeof list>('GET', `/api/agents/${agent.id}/history`).then(setList);
  useEffect(() => { void reload(); }, [agent.id, agent]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Panel icon="undo" kicker="" title="">
      {list && !list.length && <Empty icon="undo">When you change something on this agent it shows up here, and you can undo it.</Empty>}
      {!!list?.length && (
        <Rows>{list.map((e) => (
          <Row key={e.id} label={Object.keys(e.next || {}).filter((k) => k !== 'pos').map((k) => LABEL[k] || k).join(', ')}
            hint={<>{Object.keys(e.next || {}).filter((k) => k !== 'pos').map((k) => <span key={k} className="kp-diff"><s>{show(e.prev?.[k])}</s> → <b>{show(e.next?.[k])}</b></span>)}<span className="kp-mono"> · {when(e.ts)}</span></>}>
            <button className="btn sm ghost" onClick={async () => { await api('POST', `/api/agents/${agent.id}/undo`, { entryId: e.id }); void reload(); }}>Undo</button>
          </Row>
        ))}</Rows>
      )}
    </Panel>
  );
}

// ── Atividade, conversas, o que mostrou e uso ──
function ActivityList({ agent }: { agent: Agent }) {
  const act = useActivity(agent);
  const agents = useStore((s) => s.agents);
  const artifacts = useStore((s) => s.artifacts);
  const rows = useMemo(() => (act || []).filter(({ item }) => item.kind !== 'turn' || item.stop === 'error').reverse().slice(0, 150), [act]);
  return (
    <Panel icon="clock" kicker="" title="">
      {act && !rows.length && <Empty icon="clock">Nothing done yet.</Empty>}
      <div className="kp-list">{rows.map(({ threadId, item }) => {
        let icon: IconName = 'dots', text = '', tone: 'bad' | 'warn' | undefined;
        if (item.kind === 'user') { icon = 'chat'; text = `${item.from ? `${item.from} asked` : 'You asked'}: ${item.text.slice(0, 120)}`; }
        else if (item.kind === 'tool') { icon = item.category === 'web' ? 'globe' : item.category === 'run' ? 'terminal' : item.category === 'edit' ? 'edit' : item.category === 'read' ? 'read' : 'sparkle'; text = item.title; tone = item.status === 'error' ? 'bad' : undefined; }
        else if (item.kind === 'approval') { icon = 'shield'; text = `Asked for approval: ${item.title}`; tone = item.status === 'pending' ? 'warn' : undefined; }
        else if (item.kind === 'artifact') { icon = 'eye'; text = `Showed ${artifacts.find((a) => a.id === item.artifactId)?.title || 'something'}`; }
        else if (item.kind === 'handoff') { icon = 'users'; text = `Asked ${agents.find((a) => a.id === item.toAgentId)?.name}: ${item.text.slice(0, 80)}`; }
        else if (item.kind === 'notice') { icon = 'info'; text = item.text.slice(0, 140); tone = 'bad'; }
        else if (item.kind === 'turn') { icon = 'info'; text = 'Stopped with an error'; tone = 'bad'; }
        return <Item key={item.id} tone={tone} icon={<Icon name={icon} size={14} />} title={text} right={when(item.ts)} onClick={() => item.kind === 'artifact' ? showArtifact(item.artifactId) : openThread(agent, threadId)} />;
      })}</div>
    </Panel>
  );
}
function ThreadsList({ agent }: { agent: Agent }) {
  const threads = useStore((s) => s.threads);
  const live = useStore((s) => s.live[agent.id]);
  const [q, setQ] = useState('');
  const mine = threads.filter((t) => t.agentId === agent.id && t.title.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <Panel icon="chat" kicker="" title="" actions={<button className="btn sm" onClick={() => { setThread(agent.id, null); setUi({ panel: null, chatOpen: true }); }}><Icon name="plus" size={13} />New conversation</button>}>
      <input className="kp-input" placeholder="Search conversations…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="kp-list">
        {mine.map((t) => (
          <Item key={t.id} icon={live?.runningThreads.includes(t.id) ? <span className="spin" /> : <Icon name="chat" size={14} />} title={t.title}
            meta={t.origin?.kind === 'routine' ? 'routine' : t.origin?.kind === 'agent' ? 'from a teammate' : undefined}
            right={<>{when(t.updatedAt)}<span role="button" tabIndex={0} className="icon-btn" title="Archive" onClick={(e) => { e.stopPropagation(); void api('PATCH', `/api/threads/${t.id}`, { archived: true }); }}><Icon name="trash" size={13} /></span></>}
            onClick={() => { openAgent(agent.id); openThread(agent, t.id); }} />
        ))}
        {!mine.length && <Empty icon="chat">No conversations.</Empty>}
      </div>
    </Panel>
  );
}
function ShownList({ agent }: { agent: Agent }) {
  const list = useStore((s) => s.artifacts.filter((a) => a.agentId === agent.id).sort((a, b) => b.createdAt - a.createdAt));
  const seen = useStore((s) => s.ui.seen);
  return (
    <Panel icon="eye" kicker="" title="">
      {!list.length && <Empty icon="eye">When {agent.name} wants to show you a page, a document or the screen, it appears here and on the map.</Empty>}
      <div className="kp-list">{list.map((a) => (
        <Item key={a.id} icon={<Icon name={a.kind === 'screen' ? 'screen' : a.kind === 'url' ? 'globe' : 'file'} size={14} />} title={<>{a.title}{!seen[a.id] && <i className="new-dot" />}</>}
          meta={a.note || a.path || a.url || 'screen'} right={when(a.createdAt)} onClick={() => showArtifact(a.id)} />
      ))}</div>
    </Panel>
  );
}
function UsageView({ agent }: { agent: Agent }) {
  const [u, setU] = useState<{ missingTokens: boolean; days: { missingTokens: boolean; day: number; turns: number; tokens: number; costUsd: number; ms: number }[]; tools: number } | null>(null);
  useEffect(() => { void api<typeof u>('GET', `/api/agents/${agent.id}/usage`).then(setU); }, [agent.id]);
  const max = Math.max(1, ...(u?.days.map((d) => d.tokens) || [1]));
  const tot = u?.days.reduce((a, d) => ({ t: a.t + d.turns, k: a.k + d.tokens, c: a.c + d.costUsd }), { t: 0, k: 0, c: 0 });
  const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return (
    <Panel icon="gauge" kicker="" title="">
      <div className="kp-stats">
        <div><b>{tot?.t ?? '—'}</b><span>replies</span></div>
        <div><b>{u?.missingTokens ? 'Unavailable' : tot ? tot.k.toLocaleString() : '—'}</b><span>tokens</span></div>
        <div><b>{tot?.c ? `$${tot.c.toFixed(2)}` : '—'}</b><span>reported cost</span></div>
        <div><b>{u?.tools ?? '—'}</b><span>tools</span></div>
      </div>
      <div className="bars">
        {u?.days.map((d) => {
          const v = d.tokens;
          return (
            <div key={d.day} className="bar-col" title={`${d.turns} replies · ${d.missingTokens ? 'tokens unavailable' : d.tokens.toLocaleString() + ' tokens'}`}>
              <i style={{ height: `${Math.max(2, (v / max) * 100)}%`, background: agent.color }} />
              <span>{WD[new Date(d.day).getDay()]}</span>
            </div>
          );
        })}
      </div>
      <p className="kp-note">Numbers from the engine. Cost only shows when the engine reports it (API accounts).</p>
    </Panel>
  );
}
export const ActivityTabsPanel = ({ agent }: { agent: Agent }) => {
  const n = useStore((s) => s.threads.filter((t) => t.agentId === agent.id).length);
  return (
    <Panel icon="clipboard" kicker="Activity" title={`${n} ${n === 1 ? 'conversation' : 'conversations'}`} tabs={[
      { id: 'act', label: 'What they did', render: () => <ActivityList agent={agent} /> },
      { id: 'threads', label: 'Conversations', render: () => <ThreadsList agent={agent} /> },
      { id: 'shown', label: 'Shown to you', render: () => <ShownList agent={agent} /> },
      { id: 'usage', label: 'Usage · 7 days', render: () => <UsageView agent={agent} /> },
    ]} />
  );
};
