import { useState } from 'react';
import type { Agent, Item, ToolCategory } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { api, openAgent, setThread, showArtifact, useStore } from '../store.ts';
import { Markdown } from './Markdown.tsx';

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
  n(c('read'), 'leu 1 ficheiro', 'leu # ficheiros');
  n(c('edit'), 'editou 1 ficheiro', 'editou # ficheiros');
  n(c('run'), 'correu 1 comando', 'correu # comandos');
  n(c('search'), 'fez 1 pesquisa', 'fez # pesquisas');
  n(c('web'), 'abriu 1 página', 'abriu # páginas');
  n(c('agent'), 'falou com 1 agente', 'falou com # agentes');
  n(c('show') + c('other'), 'usou 1 ferramenta', 'usou # ferramentas');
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
    <div className="tool">
      <button className="tool-head" onClick={() => setOpen((v) => !v)}>
        <Icon name={CAT_ICON[t.category || 'other']} size={13} />
        <span>{t.title}</span>
        {t.status === 'running' ? <span className="spin" /> : t.status === 'error' ? <em className="err">erro</em> : null}
      </button>
      {open && (
        <div className="tool-body">
          {t.input && <><div className="tool-k">entrada</div><pre>{t.input}</pre></>}
          {t.output && <><div className="tool-k">resultado</div><pre>{t.output}</pre></>}
          {!t.input && !t.output && <div className="tool-k">sem detalhes</div>}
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
        <Icon name="sparkle" size={13} /> {streaming ? 'A pensar…' : 'Pensou'} <Icon name="chevron" size={12} className="chev" />
      </button>
      {show && <div className="thinking-body">{text}</div>}
    </div>
  );
}

export function UserMsg({ text, from, files, onRetry }: { text: string; from?: string; files?: string[]; onRetry?: () => void }) {
  return (
    <div className="user-msg">
      {from && <div className="from">de {from}</div>}
      <div className="bubble">{text}</div>
      {files?.length ? <div className="files">{files.map((f) => <span key={f} className="chip"><Icon name="file" size={12} />{f.split(/[\\/]/).pop()}</span>)}</div> : null}
      {onRetry && <div className="msg-actions"><button onClick={onRetry} title="Enviar outra vez"><Icon name="retry" size={13} /></button><button onClick={() => navigator.clipboard.writeText(text)} title="Copiar"><Icon name="copy" size={13} /></button></div>}
    </div>
  );
}

export function AssistantText({ text, streaming }: { text: string; streaming?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="asst">
      <Markdown text={text} />
      {streaming && <span className="caret" />}
      {!streaming && (
        <div className="msg-actions">
          <button title="Copiar" onClick={() => { void navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1200); }}><Icon name={copied ? 'check' : 'copy'} size={13} /></button>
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
        if (/^(content|newString|new_string|text)$/.test(k)) out.push(`${k}:`, ...lines.slice(0, 6).map((l) => `+ ${l}`), ...(lines.length > 6 ? [`  … mais ${lines.length - 6} linhas`] : []));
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
      <div className="card-k" style={{ color: pending ? 'var(--c-amber)' : 'var(--c-text-3)' }}>{pending ? `${agent.name.toUpperCase()} PRECISA DE TI` : 'PEDIDO'}</div>
      <div className="card-t">{item.title}</div>
      {item.detail && <pre className="card-pre">{detailLines(item.detail, 20).join(String.fromCharCode(10))}</pre>}
      {pending ? (
        <div className="card-actions">
          <button className="btn primary" onClick={() => decide('allow')}>Permitir</button>
          <button className="btn" onClick={() => decide('always')}>Permitir sempre</button>
          <button className="btn ghost" onClick={() => decide('deny')}>Recusar</button>
        </div>
      ) : (
        <div className="card-st" style={{ color: item.status === 'allowed' ? 'var(--c-mint)' : 'var(--c-text-3)' }}>
          {item.status === 'allowed' ? (item.always ? '✓ Permitido sempre' : '✓ Permitido') : item.status === 'denied' ? '✕ Recusado' : 'Expirou'}
        </div>
      )}
    </div>
  );
}

export function Question({ item, threadId, agent }: { item: Extract<Item, { kind: 'question' }>; threadId: string; agent: Agent }) {
  const [text, setText] = useState('');
  const pending = item.status === 'pending';
  const answer = (a: string) => { if (a.trim()) void api('POST', `/api/threads/${threadId}/answer`, { itemId: item.id, answer: a.trim() }); };
  return (
    <div className={`card approval ${pending ? 'pending' : ''}`}>
      <div className="card-k" style={{ color: pending ? 'var(--c-amber)' : 'var(--c-text-3)' }}>{pending ? `${agent.name.toUpperCase()} PERGUNTA` : 'PERGUNTA'}</div>
      <div className="card-t">{item.title}</div>
      {pending ? (
        <>
          <div className="card-actions wrap">{item.options.map((o) => <button key={o} className="btn" onClick={() => answer(o)}>{o}</button>)}</div>
          <form className="ask-free" onSubmit={(e) => { e.preventDefault(); answer(text); setText(''); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ou escreve outra resposta…" />
          </form>
        </>
      ) : <div className="card-st" style={{ color: item.status === 'answered' ? 'var(--c-mint)' : 'var(--c-text-3)' }}>{item.status === 'answered' ? `✓ ${item.answer}` : 'Já não era preciso'}</div>}
    </div>
  );
}

export function ArtifactCard({ id, agent }: { id: string; agent: Agent }) {
  const a = useStore((s) => s.artifacts.find((x) => x.id === id));
  if (!a) return null;
  const kind = a.kind === 'screen' ? 'ecrã ao vivo' : a.kind === 'url' ? 'página web' : (a.path?.split('.').pop() || 'ficheiro').toUpperCase();
  return (
    <button className="card artifact" onClick={() => showArtifact(a.id)}>
      <span className="art-ic"><Icon name={a.kind === 'screen' ? 'screen' : a.kind === 'url' ? 'globe' : 'file'} size={18} /></span>
      <span className="art-txt">
        <span className="art-k">{agent.name} quer mostrar-te</span>
        <b>{a.title}</b>
        <span className="art-meta">{kind}{a.note ? ` · ${a.note}` : ''}</span>
      </span>
      <span className="btn primary sm">Ver</span>
    </button>
  );
}

export function ProposalCard({ id }: { id: string }) {
  const p = useStore((s) => s.proposals.find((x) => x.id === id));
  if (!p) return null;
  const decide = (accept: boolean) => api('POST', `/api/proposals/${p.id}`, { accept });
  return (
    <div className="card proposal">
      <div className="card-k">PROPOSTA DO CLIPY</div>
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
          <button className="btn primary" onClick={() => decide(true)}>Criar {p.agents.length === 1 ? 'agente' : `${p.agents.length} agentes`}</button>
          <button className="btn ghost" onClick={() => decide(false)}>Agora não</button>
        </div>
      ) : <div className="card-st">{p.status === 'accepted' ? '✓ Criados — já estão no mapa' : 'Recusada'}</div>}
    </div>
  );
}

export function Handoff({ item }: { item: Extract<Item, { kind: 'handoff' }> }) {
  const to = useStore((s) => s.agents.find((a) => a.id === item.toAgentId));
  if (!to) return null;
  return (
    <button className="handoff-row" onClick={() => { openAgent(to.id); if (item.threadId) setThread(to.id, item.threadId); }}>
      <Face shape={to.shape} color={to.color} size={24} />
      <span>Pediu a <b style={{ color: to.color }}>{to.name}</b>: {item.text}</span>
      <Icon name="chevron" size={13} />
    </button>
  );
}

export function Notice({ item }: { item: Extract<Item, { kind: 'notice' }> }) {
  return (
    <div className={`notice ${item.tone}`}>
      <Icon name="info" size={14} />
      <div><Markdown text={item.text} /></div>
    </div>
  );
}

export function TurnMeta({ item }: { item: Extract<Item, { kind: 'turn' }> }) {
  const s = Math.round(item.durationMs / 1000);
  const t = s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
  if (item.stop && /interrupt|cancel/i.test(item.stop)) return <div className="turn-meta">Parado por ti · {t}</div>;
  return <div className="turn-meta">{t}{item.costUsd ? ` · $${item.costUsd.toFixed(3)}` : ''}</div>;
}
