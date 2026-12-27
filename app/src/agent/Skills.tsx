// O que o agente sabe fazer e com que contas: skills, ferramentas ligadas e sessões guardadas.
import { useCallback, useEffect, useState } from 'react';
import type { Agent, SavedLogin } from '../../../shared/types.ts';
import { pickFolder } from '../bridge.ts';
import { Icon } from '../ui/Icon.tsx';
import { Confirm, Empty, Field, Item, Panel, Pills, Rows, Sec, Switch, Toggle } from '../ui/kit.tsx';
import { api, useStore } from '../store.ts';

interface Skill { name: string; description: string; where: 'agent folder' | 'account'; path: string; active: boolean }
type Draft = { from: 'link' | 'write'; link: string; name: string; description: string; body: string };

export function SkillsList({ agent }: { agent: Agent }) {
  const [list, setList] = useState<Skill[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState<Skill | null>(null);
  const load = useCallback(() => void api<Skill[]>('GET', `/api/agents/${agent.id}/skills`).then(setList).catch(() => setList([])), [agent.id, agent.engine, agent.ownSetup, agent.cwd]);
  useEffect(load, [load]);
  const send = async (method: 'POST' | 'DELETE', body: object) => {
    setBusy(true); setError('');
    try { await api(method, `/api/agents/${agent.id}/skills`, body); setDraft(null); load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const fromFolder = async () => { const path = await pickFolder(); if (path) await send('POST', { path }); };
  const mine = list?.filter((s) => s.active) || [], spare = list?.filter((s) => !s.active) || [];
  return (
    <Panel icon="code" kicker="" title="" desc="A skill is a way of working the agent reads when the subject comes up."
      actions={!draft && <button className="btn sm" onClick={() => setDraft({ from: 'link', link: '', name: '', description: '', body: '' })}><Icon name="plus" size={13} />Add skill</button>}>
      {draft && (
        <Sec label="New skill" aside={<button className="btn sm ghost" onClick={() => { setDraft(null); setError(''); }}>Cancel</button>}>
          <Pills value={draft.from} options={[{ id: 'link', label: 'From GitHub or a folder' }, { id: 'write', label: 'Write it' }]} onChange={(from) => setDraft({ ...draft, from })} />
          {draft.from === 'link' ? <>
            <Field label="GitHub link" hint="Open the skill’s folder on GitHub and copy the address. Read a skill before you trust it: the agent follows it."><input className="mono" value={draft.link} placeholder="https://github.com/owner/repo/tree/main/skills/name" onChange={(e) => setDraft({ ...draft, link: e.target.value })} /></Field>
            <div className="kp-actions"><button className="btn sm" disabled={busy} onClick={() => void fromFolder()}><Icon name="folder" size={13} />Choose a folder…</button><button className="btn sm primary" disabled={busy || !draft.link.trim()} onClick={() => void send('POST', { link: draft.link })}>{busy ? 'Adding…' : 'Add'}</button></div>
          </> : <>
            <Field label="Name"><input value={draft.name} placeholder="weekly-report" onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="When to use it"><input value={draft.description} placeholder="When I ask for the weekly report" onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
            <Field label="Steps"><textarea rows={8} value={draft.body} placeholder={'1. Read the numbers in…\n2. Write it like this…'} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></Field>
            <div className="kp-actions"><button className="btn sm primary" disabled={busy || !draft.name.trim() || !draft.description.trim() || !draft.body.trim()} onClick={() => void send('POST', { name: draft.name, description: draft.description, body: draft.body })}>Save</button></div>
          </>}
        </Sec>
      )}
      {error && <p className="hint warn" role="alert">{error}</p>}
      {gone && <Confirm text={`Remove “${gone.name}” from ${agent.name}? Its folder is deleted.`} yes="Remove" onNo={() => setGone(null)} onYes={() => { void send('DELETE', { path: gone.path }); setGone(null); }} />}
      <div className="kp-list">
        {list && !mine.length && !draft && <Empty icon="code">No skills yet. You can also ask {agent.name} to save one after showing how you like something done.</Empty>}
        {mine.map((s) => <Item key={s.path} icon={<Icon name="code" size={14} />} title={s.name} meta={s.description || 'no description'}
          right={s.where === 'account' ? 'from your setup' : <button className="icon-btn" title="Remove" onClick={() => setGone(s)}><Icon name="trash" size={14} /></button>} />)}
      </div>
      {!!spare.length && (
        <Sec label="In your Claude Code">
          <p>{agent.name} doesn’t load these, so each conversation starts lighter. Add the ones it needs.</p>
          <div className="kp-list">{spare.map((s) => <Item key={s.path} icon={<Icon name="code" size={14} />} title={s.name} meta={s.description} right={<button className="btn sm" disabled={busy} onClick={() => void send('POST', { path: s.path })}>Add</button>} />)}</div>
        </Sec>
      )}
    </Panel>
  );
}

// ── Ferramentas ligadas e desligadas ──
const PLAIN: Record<string, string> = { Bash: 'Run commands', PowerShell: 'Run PowerShell commands', Read: 'Read files', Edit: 'Edit files', Write: 'Write files', Glob: 'Find files', Grep: 'Search in files', WebFetch: 'Open web pages', WebSearch: 'Search the web', Task: 'Start helpers', Agent: 'Start helpers', TodoWrite: 'Keep a task list', Skill: 'Use skills', AskUserQuestion: 'Ask you questions' };
const human = (t: string) => t.replace(/^(clipy|agent_browser)_/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
export function ToolsList({ agent }: { agent: Agent }) {
  const [seen, setSeen] = useState<string[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const off = new Set(agent.offTools || []);
  useEffect(() => { void api<{ tools: string[] }>('GET', `/api/agents/${agent.id}/tools`).then((r) => setSeen(r.tools)).catch(() => setSeen([])); }, [agent.id]);
  const save = (next: Set<string>) => void api('PATCH', `/api/agents/${agent.id}`, { offTools: [...next] });
  const flip = (names: string[], on: boolean) => { const next = new Set(off); for (const n of names) if (on) next.delete(n); else next.add(n); save(next); };
  const groups = new Map<string, string[]>();
  for (const t of [...new Set([...(seen || []), ...off])]) {
    const m = /^mcp__(.+?)__(.+)$/.exec(t);
    const g = m ? (m[1] === 'clipy' ? 'Clipy' : m[1] === 'clipy_browser' ? 'Browser' : m[1]) : 'Built in';
    groups.set(g, [...(groups.get(g) || []), t]);
  }
  return (
    <Panel icon="sliders" kicker="" title="" desc="Every tool takes room in each message. Turn off what this agent never needs and it gets quicker, cheaper and more focused.">
      {agent.engine === 'claude' && <Rows><Toggle label="Use my Claude Code setup" hint={`Off: ${agent.name} only gets the apps and skills you add here. On: also everything from your own Claude Code.`} on={agent.ownSetup !== false} onChange={(v) => void api('PATCH', `/api/agents/${agent.id}`, { ownSetup: v })} /></Rows>}
      {agent.engine !== 'claude' ? <p className="kp-note">Choosing tools one by one works with Claude Code agents.</p>
        : seen && !groups.size ? <Empty icon="sliders">The list appears after {agent.name}’s first conversation.</Empty>
        : [...groups].map(([name, tools]) => {
          const on = tools.filter((t) => !off.has(t)).length;
          return (
            <div key={name} className="tl-group">
              <div className="tl-head">
                <button aria-expanded={open === name} onClick={() => setOpen(open === name ? null : name)}><Icon name="chevron" size={13} /><b>{name}</b><em>{on === tools.length ? `${on} on` : `${on} of ${tools.length} on`}</em></button>
                {name !== 'Clipy' && name !== 'Built in' && <Switch on={on > 0} onChange={(v) => flip(tools, v)} label={name} />}
              </div>
              {open === name && <div className="tl-list">{tools.sort().map((t) => { const short = t.replace(/^mcp__.+?__/, ''); return <div key={t} className="tl-row"><span>{PLAIN[short] || human(short)}</span><Switch on={!off.has(t)} onChange={(v) => flip([t], v)} label={short} /></div>; })}</div>}
            </div>
          );
        })}
      <p className="kp-note">Changes apply from the next conversation.</p>
    </Panel>
  );
}

// ── Sessões guardadas ──
export function LoginsList({ agent }: { agent: Agent }) {
  const logins = useStore((s) => s.logins);
  const canSave = useStore((s) => s.host.vault);
  const [form, setForm] = useState<{ id?: string; name: string; url: string; username: string; password: string } | null>(null);
  const [error, setError] = useState('');
  const [gone, setGone] = useState<SavedLogin | null>(null);
  const save = async () => {
    if (!form) return;
    setError('');
    const old = logins.find((l) => l.id === form.id);
    try { await api('POST', '/api/logins', { ...form, agents: old ? old.agents : [agent.id] }); setForm(null); } catch (e) { setError((e as Error).message); }
  };
  const allow = (l: SavedLogin, on: boolean) => void api('POST', '/api/logins', { id: l.id, agents: on ? [...l.agents, agent.id] : l.agents.filter((a) => a !== agent.id) }).catch((e) => setError((e as Error).message));
  return (
    <Panel icon="key" kicker="" title="" desc={`Accounts ${agent.name} can sign in with, in its own browser. Clipy types the password on the site you saved; the agent is never given it.`}
      actions={!form && canSave && <button className="btn sm" onClick={() => setForm({ name: '', url: '', username: '', password: '' })}><Icon name="plus" size={13} />Add sign-in</button>}>
      {form && (
        <Sec label={form.id ? 'Change sign-in' : 'New sign-in'}>
          <Field label="Sign-in page" hint="The address where you type the password. It is only typed there."><input className="mono" value={form.url} placeholder="https://example.com/login" onChange={(e) => setForm({ ...form, url: e.target.value })} /></Field>
          <Field label="Name"><input value={form.name} placeholder="Example" onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="User name or email"><input value={form.username} autoComplete="off" onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
          <Field label="Password"><input type="password" value={form.password} autoComplete="new-password" placeholder={form.id ? 'Leave empty to keep it' : ''} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <div className="kp-actions"><button className="btn sm ghost" onClick={() => { setForm(null); setError(''); }}>Cancel</button><button className="btn sm primary" disabled={!form.url.trim() || (!form.id && !form.password)} onClick={() => void save()}>Save</button></div>
        </Sec>
      )}
      {error && <p className="hint warn" role="alert">{error}</p>}
      {gone && <Confirm text={`Remove the sign-in “${gone.name}” for every agent?`} yes="Remove" onNo={() => setGone(null)} onYes={() => { void api('DELETE', `/api/logins/${gone.id}`); setGone(null); }} />}
      {!logins.length && !form && <Empty icon="key">{canSave ? `Nothing saved. You can also take control of ${agent.name}’s browser and sign in there yourself.` : `Passwords can be saved in the installed Clipy app. Here, take control of ${agent.name}’s browser and sign in there yourself.`}</Empty>}
      <div className="kp-list">
        {logins.map((l) => (
          <Item key={l.id} icon={<Icon name="key" size={14} />} title={l.name} meta={`${new URL(l.url).hostname}${l.username ? ` · ${l.username}` : ''}`} right={<>
            <Switch on={l.agents.includes(agent.id)} onChange={(v) => allow(l, v)} label={`${agent.name} can use ${l.name}`} />
            <button className="icon-btn" title="Change" onClick={() => setForm({ id: l.id, name: l.name, url: l.url, username: l.username, password: '' })}><Icon name="edit" size={14} /></button>
            <button className="icon-btn" title="Remove" onClick={() => setGone(l)}><Icon name="trash" size={14} /></button>
          </>} />
        ))}
      </div>
    </Panel>
  );
}
