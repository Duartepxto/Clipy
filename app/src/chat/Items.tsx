import { useState } from 'react';
import type { Agent, Item, McpServer, ToolCategory } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { isLinkedWorkspace } from '../bridge.ts';
import { api, openAgent, setThread, showArtifact, useStore } from '../store.ts';
import { Markdown } from './Markdown.tsx';
import { OfferForm } from '../agent/AppCatalog.tsx';

type ToolItem = Extract<Item, { kind: 'tool' }>;

const CAT_ICON: Record<ToolCategory, IconName> = {
  read: 'read', edit: 'edit', run: 'terminal', search: 'search', web: 'globe', agent: 'users', show: 'eye', other: 'sparkle',
};

/** Junta ferramentas seguidas num só bloco, como no Claude. */
export type Block = { kind: 'item'; item: Item } | { kind: 'tools'; id: string; items: ToolItem[] };
export function group(items: Item[]): Block[] {
  const out: Block[] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    if (it.kind === 'tool') {
      if (last?.kind === 'tools') last.items.push(it);
      else out.push({ kind: 'tools', id: it.id, items: [it] });
    } else out.push({ kind: 'item', item: it });
  }
  return out;
}

function summary(items: ToolItem[]): string {
  const c = (cat: ToolCategory) => items.filter((i) => i.category === cat).length;
  const parts: string[] = [];
  const n = (k: number, one: string, many: string) => k && parts.push(k === 1 ? one : many.replace('#', String(k)));
  n(c('read'), 'read 1 file', 'read # files');
  n(c('edit'), 'edited 1 file', 'edited # files');
  n(c('run'), 'ran 1 command', 'ran # commands');
  n(c('search'), 'did 1 search', 'did # searches');
  n(c('web'), 'opened 1 page', 'opened # pages');
  n(c('agent'), 'talked to 1 agent', 'talked to # agents');
  n(c('show') + c('other'), 'used 1 tool', 'used # tools');
  const s = parts.join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function ToolGroup({ items }: { items: ToolItem[] }) {
  const running = items.find((i) => i.status === 'running');
  const failed = items.some((i) => i.status === 'error');
  const mode = useStore((s) => s.settings.toolSteps);
  const [open, setOpen] = useState(mode === 'expanded');
  return (
    <div className={`tools ${open ? 'open' : ''}`}>
      <button className="tools-head" onClick={() => setOpen((v) => !v)}>
        {running ? <span className="spin" /> : <Icon name={failed ? 'info' : 'check'} size={13} className={failed ? 'err' : 'ok'} />}
        <span className="tools-title">{running ? running.title : summary(items)}</span>
        <Icon name="chevron" size={13} className="chev" />
      </button>
      {open && (
        <div className="tools-list">
          {items.map((t) => <ToolRow key={t.id} t={t} />)}
        </div>
      )}
    </div>
  );
}

function ToolRow({ t }: { t: ToolItem }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`tool ${t.sub ? 'sub' : ''}`} title={t.sub ? 'Done by a helper it started' : undefined}>
      <button className="tool-head" onClick={() => setOpen((v) => !v)}>
        <Icon name={CAT_ICON[t.category || 'other']} size={13} />
        <span>{t.title}</span>
        {t.status === 'running' ? <span className="spin" /> : t.status === 'error' ? <em className="err">error</em> : null}
      </button>
      {open && (
        <div className="tool-body">
          {t.input && <><div className="tool-k">input</div><pre>{t.input}</pre></>}
          {t.output && <><div className="tool-k">result</div><pre>{t.output}</pre></>}
          {!t.input && !t.output && <div className="tool-k">no details</div>}
        </div>
      )}
    </div>
  );
}

export function Thinking({ text, streaming }: { text: string; streaming?: boolean }) {
  const [open, setOpen] = useState(false);
  const show = open || streaming;
  return (
    <div className={`thinking ${show ? 'open' : ''}`}>
      <button onClick={() => setOpen((v) => !v)}>
        <Icon name="sparkle" size={13} /> {streaming ? 'Thinking…' : 'Thought'} <Icon name="chevron" size={12} className="chev" />
      </button>
      {show && <div className="thinking-body">{text}</div>}
    </div>
  );
}

export function UserMsg({ text, from, files, onRetry, mark, side }: { text: string; from?: string; files?: string[]; onRetry?: () => void; mark?: string; side?: boolean }) {
  return (
    <div className={`user-msg ${side ? 'side' : ''}`}>
      {from && <div className="from">from {from}</div>}
      <div className="bubble">{text}</div>
      {files?.length ? <div className="files">{files.map((f) => <span key={f} className="chip"><Icon name="file" size={12} />{f.split(/[\\/]/).pop()}</span>)}</div> : null}
      {mark && <div className="msg-mark">{mark}</div>}
      {onRetry && <div className="msg-actions"><button onClick={onRetry} title="Send again"><Icon name="retry" size={13} /></button><button onClick={() => navigator.clipboard.writeText(text)} title="Copy"><Icon name="copy" size={13} /></button></div>}
    </div>
  );
}

export function AssistantText({ text, streaming, side }: { text: string; streaming?: boolean; side?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={`asst ${side ? 'side' : ''}`}>
      {side && <div className="side-k"><Icon name="chat" size={12} /> On the side</div>}
      <Markdown text={text} />
      {streaming && <span className="caret" />}
      {!streaming && (
        <div className="msg-actions">
          <button title="Copy" onClick={() => { void navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1200); }}><Icon name={copied ? 'check' : 'copy'} size={13} /></button>
        </div>
      )}
    </div>
  );
}

/** O detalhe de um pedido vem como JSON da ferramenta: mostra-se como linhas legíveis. */
function detailLines(detail: string, max = 14): string[] {
  try {
    const o = JSON.parse(detail);
    if (o && typeof o === 'object' && !Array.isArray(o)) {
      const out: string[] = [];
      // o que mais interessa primeiro: onde, e o que se corre
      const first = (k: string) => (/^(path|filePath|file_path|command|url|pattern)$/.test(k) ? 0 : 1);
      for (const [k, v] of Object.entries(o as Record<string, unknown>).sort((a, b) => first(a[0]) - first(b[0]))) {
        const text = typeof v === 'string' ? v : JSON.stringify(v);
        const lines = text.split(String.fromCharCode(10));
        if (/^(content|newString|new_string|text)$/.test(k)) out.push(`${k}:`, ...lines.slice(0, 6).map((l) => `+ ${l}`), ...(lines.length > 6 ? [`  … ${lines.length - 6} more lines`] : []));
        else if (/^(oldString|old_string)$/.test(k)) out.push(`${k}:`, ...lines.slice(0, 6).map((l) => `- ${l}`));
        else out.push(`${k}: ${text.length > 140 ? `${text.slice(0, 140)}…` : text}`);
      }
      while (out.length && /^[+-] ?$/.test(out[out.length - 1])) out.pop();
      return out.slice(0, max);
    }
  } catch { /* não é JSON */ }
  return detail.split(String.fromCharCode(10)).slice(0, max);
}

export function Approval({ item, threadId, agent }: { item: Extract<Item, { kind: 'approval' }>; threadId: string; agent: Agent }) {
  const decide = (decision: 'allow' | 'deny' | 'always') => api('POST', `/api/threads/${threadId}/approve`, { itemId: item.id, decision });
  const pending = item.status === 'pending';
  return (
    <div className={`card approval ${pending ? 'pending' : ''} ${item.status === 'allowed' ? 'confirm-pulse' : ''}`}>
      <div className="card-k" style={{ color: pending ? 'var(--c-amber)' : 'var(--c-text-3)' }}>{pending ? `${agent.name} needs you` : 'Request'}</div>
      <div className="card-t">{item.title}</div>
      {item.risk && <p className="card-risk"><Icon name="info" size={13} />{item.risk}</p>}
      {item.detail && <pre className="card-pre">{detailLines(item.detail, 20).join(String.fromCharCode(10))}</pre>}
      {pending ? (
        <div className="card-actions">
          <button className="btn primary" onClick={() => decide('allow')}>Allow</button>
          {!item.tool.startsWith('clipy_') && !item.risk && <button className="btn" onClick={() => decide('always')}>Always allow</button>}
          <button className="btn ghost" onClick={() => decide('deny')}>Deny</button>
        </div>
      ) : (
        <div className="card-st" style={{ color: item.status === 'allowed' ? 'var(--c-mint)' : 'var(--c-text-3)' }}>
          {item.status === 'allowed' ? (item.always ? '✓ Always allowed' : '✓ Allowed') : item.status === 'denied' ? '✕ Denied' : 'Expired'}
        </div>
      )}
    </div>
  );
}

export function Question({ item, threadId, agent }: { item: Extract<Item, { kind: 'question' }>; threadId: string; agent: Agent }) {
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const pending = item.status === 'pending';
  const answer = (a: string) => { if (a.trim()) void api('POST', `/api/threads/${threadId}/answer`, { itemId: item.id, answer: a.trim() }); };
  return (
    <div className={`card approval ${pending ? 'pending' : ''}`}>
      <div className="card-k" style={{ color: pending ? 'var(--c-amber)' : 'var(--c-text-3)' }}>{pending ? `${agent.name} asks` : 'Question'}</div>
      <div className="card-t">{item.title}</div>
      {pending ? (
        <>
          {item.details || item.multi ? (
            <div className="q-opts" role={item.multi ? 'group' : undefined}>
              {item.options.map((o, i) => {
                const on = chosen.includes(o);
                return (
                  <button key={o} className={`q-opt ${on ? 'on' : ''}`} aria-pressed={item.multi ? on : undefined} onClick={() => (item.multi ? setChosen(on ? chosen.filter((x) => x !== o) : [...chosen, o]) : answer(o))}>
                    <span><b>{o}</b>{item.details?.[i] && <em>{item.details[i]}</em>}</span>{item.multi && <i className="q-tick">{on && <Icon name="check" size={12} stroke={2.4} />}</i>}
                  </button>
                );
              })}
              {item.multi && <button className="btn primary" disabled={!chosen.length} onClick={() => answer(item.options.filter((o) => chosen.includes(o)).join(', '))}>Send {chosen.length || ''}</button>}
            </div>
          ) : <div className="card-actions wrap">{item.options.map((o) => <button key={o} className="btn" onClick={() => answer(o)}>{o}</button>)}</div>}
          <form className="ask-free" onSubmit={(e) => { e.preventDefault(); answer(text); setText(''); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Or type another answer…" />
          </form>
        </>
      ) : <div className="card-st" style={{ color: item.status === 'answered' ? 'var(--c-mint)' : 'var(--c-text-3)' }}>{item.status === 'answered' ? `✓ ${item.answer}` : 'No longer needed'}</div>}
    </div>
  );
}

export function ArtifactCard({ id, agent }: { id: string; agent: Agent }) {
  const a = useStore((s) => s.artifacts.find((x) => x.id === id));
  if (!a) return null;
  const kind = a.kind === 'screen' ? 'live screen' : a.kind === 'url' ? 'web page' : (a.path?.split('.').pop() || 'file').toUpperCase();
  return (
    <button className="card artifact" onClick={() => showArtifact(a.id)}>
      <span className="art-ic"><Icon name={a.kind === 'screen' ? 'screen' : a.kind === 'url' ? 'globe' : 'file'} size={18} /></span>
      <span className="art-txt">
        <span className="art-k">{agent.name} wants to show you</span>
        <b>{a.title}</b>
        <span className="art-meta">{kind}{a.note ? ` · ${a.note}` : ''}</span>
      </span>
      <span className="btn primary sm">View</span>
    </button>
  );
}

export function ProposalCard({ id }: { id: string }) {
  const p = useStore((s) => s.proposals.find((x) => x.id === id));
  if (!p) return null;
  const decide = (accept: boolean) => api('POST', `/api/proposals/${p.id}`, { accept });
  return (
    <div className="card proposal">
      <div className="card-k">Clipy proposes</div>
      <div className="card-t">{p.summary}</div>
      <div className="prop-agents">
        {p.agents.map((a) => (
          <div key={a.name} className="prop-agent">
            <Face shape={a.shape} color={a.color} size={46} state={p.status === 'accepted' ? 'happy' : 'idle'} />
            <div><b style={{ color: a.color }}>{a.name}</b><span>{a.role}{a.team ? ` · ${a.team}` : ''}</span></div>
          </div>
        ))}
      </div>
      {p.status === 'pending' ? (
        <div className="card-actions">
          <button className="btn primary" onClick={() => decide(true)}>Create {p.agents.length === 1 ? 'agent' : `${p.agents.length} agents`}</button>
          <button className="btn ghost" onClick={() => decide(false)}>Not now</button>
        </div>
      ) : <div className="card-st">{p.status === 'accepted' ? '✓ Created — they’re on the map' : 'Declined'}</div>}
    </div>
  );
}

export function Handoff({ item }: { item: Extract<Item, { kind: 'handoff' }> }) {
  const to = useStore((s) => s.agents.find((a) => a.id === item.toAgentId));
  const [expanded, setExpanded] = useState(false);
  const name = to?.name || item.agentName || 'teammate';
  const visit = () => { if (to) { openAgent(to.id); if (item.threadId) setThread(to.id, item.threadId); } };
  return (
    <div className="handoff-card">
      <button className="handoff-row" aria-expanded={item.result ? expanded : undefined}
        onClick={item.result ? () => setExpanded(!expanded) : visit}>
        {to ? <Face shape={to.shape} color={to.color} size={24} /> : <Icon name="users" size={24} />}
        <span>Asked <b style={{ color: to?.color }}>{name}</b>{item.text && `: ${item.text}`}</span>
        {item.status && <em className={`handoff-st ${item.status}`}>{item.status === 'working' ? 'working…' : item.status === 'done' ? 'replied' : 'couldn’t finish'}</em>}
        <Icon name={expanded ? 'chevDown' : 'chevron'} size={13} />
      </button>
      {expanded && <div><Markdown text={item.result || ''} />{to && item.threadId && <button onClick={visit}>Open conversation</button>}</div>}
    </div>
  );
}

/** Ficheiros que o turno mudou na pasta do agente, com Desfazer/Refazer (ponto de restauro de antes do turno). */
export function CheckpointRow({ item, threadId, agent }: { item: Extract<Item, { kind: 'checkpoint' }>; threadId: string; agent: Agent }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const act = (action: 'undo' | 'redo') => {
    if (busy) return;
    if (action === 'undo' && !confirm(`Put ${item.count} file${item.count === 1 ? '' : 's'} in ${agent.name}’s folder back to how they were before this turn? Files it created are removed. You can redo it.`)) return;
    setBusy(true); setErr(null);
    void api('POST', `/api/threads/${threadId}/checkpoint/${item.id}/${action}`).catch((e) => setErr((e as Error).message)).finally(() => setBusy(false));
  };
  const names = item.files.map((f) => f.split('/').pop()).slice(0, 3).join(', ');
  return (
    <div className={`checkpoint-row ${item.undone ? 'undone' : ''}`}>
      <button className="cp-files" onClick={() => setOpen((v) => !v)} title="Show the files">
        <Icon name="edit" size={13} />
        <span>{item.undone ? 'Undone: ' : 'Changed '}{item.count} file{item.count === 1 ? '' : 's'}{names ? ` · ${names}${item.count > 3 ? '…' : ''}` : ''}</span>
      </button>
      {item.undone
        ? <button className="cp-act" disabled={busy || !item.redo} onClick={() => act('redo')}>{busy ? '…' : 'Redo'}</button>
        : <button className="cp-act" disabled={busy} onClick={() => act('undo')}>{busy ? '…' : 'Undo'}</button>}
      {err && <div className="cp-err">{err}</div>}
      {open && <ul className="cp-list">{item.files.map((f) => <li key={f}>{f}</li>)}{item.count > item.files.length && <li>…and {item.count - item.files.length} more</li>}</ul>}
    </div>
  );
}

export function Notice({ item }: { item: Extract<Item, { kind: 'notice' }> }) {
  return (
    <div className={`notice ${item.tone}`}>
      <Icon name="info" size={14} />
      <div><Markdown text={item.text} />{item.tone === 'auth' && item.engine && !isLinkedWorkspace && <button className="btn sm" onClick={() => void api('POST', `/api/engines/${item.engine}/terminal`, { action: 'login' })}>Sign in…</button>}</div>
    </div>
  );
}

export function TurnMeta({ item }: { item: Extract<Item, { kind: 'turn' }> }) {
  const s = Math.round(item.durationMs / 1000);
  const t = s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
  if (item.stop && /interrupt|cancel/i.test(item.stop)) return <div className="turn-meta">Stopped by you · {t}</div>;
  return <div className="turn-meta">{t}{item.costUsd ? ` · $${item.costUsd.toFixed(3)}` : ''}</div>;
}

/** Um agente pediu uma app: preenches os dados da conta aqui e ligas (o agente nunca os vê). */
export function AppCard({ item, threadId }: { item: Extract<Item, { kind: 'app' }>; threadId: string }) {
  const agent = useStore((s) => s.agents.find((a) => a.id === item.agentId));
  const [err, setErr] = useState('');
  const o = item.offer;
  const where = o.run.type === 'http' ? new URL(o.run.url).host : o.run.pkg;
  const act = async (accept: boolean, server?: McpServer) => {
    setErr('');
    try { await api('POST', `/api/threads/${threadId}/apps/${item.id}`, { accept, server }); return true; } catch (e) { setErr((e as Error).message); return false; }
  };
  return (
    <div className="card app-offer">
      <div className="card-k">{agent ? `${agent.name} wants an app` : 'App request'}</div>
      <div className="card-t">{o.name}{o.blurb && <span className="app-offer-b"> · {o.blurb}</span>}</div>
      {item.why && <p className="app-offer-why">“{item.why}”</p>}
      <p className="app-offer-src">{o.source === 'catalog' ? 'From Clipy’s picks' : 'From the MCP registry'} · <code>{where}</code>{o.website && <> · <a href={o.website} target="_blank" rel="noreferrer">website</a></>}</p>
      {item.status === 'pending' ? (
        <>
          <OfferForm offer={o} addLabel={`Connect ${o.name}`} onAdd={(srv) => act(true, srv)} />
          <div className="card-actions"><button className="btn ghost sm" onClick={() => void act(false)}>Not now</button></div>
          {o.source !== 'catalog' && <p className="kp-note">Runs on your computer with the details you enter. Only connect apps you trust.</p>}
          {err && <p className="err">{err}</p>}
        </>
      ) : <div className="card-st">{item.status === 'added' ? `✓ Connected${agent ? ` to ${agent.name}` : ''}` : 'Not connected'}</div>}
    </div>
  );
}
