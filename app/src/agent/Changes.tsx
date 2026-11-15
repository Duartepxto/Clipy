// Alterações (como o "Changes" do Orbit): o que cada pedido teu fez o agente mudar,
// ficheiro a ficheiro, com o antes e o depois quando a engine o diz.
import { useEffect, useMemo, useState } from 'react';
import type { Agent, Item } from '../../../shared/types.ts';
import { openPath } from '../bridge.ts';
import { api, setThread, setUi, useStore } from '../store.ts';
import { Icon } from '../ui/Icon.tsx';
import { Empty, Panel } from '../ui/kit.tsx';
import { when } from './SystemPanels.tsx';

type Act = { threadId: string; item: Item };
type Tool = Extract<Item, { kind: 'tool' }>;
interface Edit { id: string; path: string; ts: number; status: Tool['status']; before: string; after: string; whole: boolean }
interface Turn { key: string; threadId: string; ask: string; ts: number; edits: Edit[] }

/** Lê o antes e o depois do pedido da ferramenta (Claude Code: old_string/new_string, content; OpenCode: oldString/newString). */
function diffOf(t: Tool): { before: string; after: string; whole: boolean } {
  try {
    const j = JSON.parse(t.input || '{}') as Record<string, unknown>;
    const s = (k: string) => (typeof j[k] === 'string' ? (j[k] as string) : '');
    const before = s('old_string') || s('oldString');
    const after = s('new_string') || s('newString');
    if (before || after) return { before, after, whole: false };
    const content = s('content') || s('file_text');
    if (content) return { before: '', after: content, whole: true };
    if (Array.isArray(j.edits)) {
      const e = j.edits as Record<string, string>[];
      return { before: e.map((x) => x.old_string || x.oldString || '').join('\n…\n'), after: e.map((x) => x.new_string || x.newString || '').join('\n…\n'), whole: false };
    }
  } catch { /* não é JSON */ }
  return { before: '', after: '', whole: false };
}

const base = (p: string) => p.split(/[\\/]/).pop() || p;
const dirOf = (p: string, cwd: string) => {
  const d = p.slice(0, Math.max(0, p.length - base(p).length - 1));
  return d.startsWith(cwd) ? d.slice(cwd.length).replace(/^[\\/]/, '') || '.' : d;
};
const lines = (s: string) => (s ? s.split('\n').length : 0);

export function ChangesPanel({ agent }: { agent: Agent }) {
  const [acts, setActs] = useState<Act[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const running = useStore((s) => s.live[agent.id]?.runningThreads.length || 0);
  const threads = useStore((s) => s.threads);
  useEffect(() => { void api<Act[]>('GET', `/api/agents/${agent.id}/activity`).then(setActs).catch(() => setActs([])); }, [agent.id, running]);

  const turns = useMemo(() => {
    const out: Turn[] = [];
    const cur = new Map<string, Turn>();
    for (const { threadId, item } of acts || []) {
      if (item.kind === 'user') { const t = { key: item.id, threadId, ask: item.text, ts: item.ts, edits: [] }; cur.set(threadId, t); out.push(t); continue; }
      if (item.kind !== 'tool' || item.category !== 'edit' || !item.paths?.length) continue;
      let t = cur.get(threadId);
      if (!t) { t = { key: `${threadId}:${item.id}`, threadId, ask: '', ts: item.ts, edits: [] }; cur.set(threadId, t); out.push(t); }
      const d = diffOf(item);
      for (const p of item.paths) t.edits.push({ id: `${item.id}:${p}`, path: p, ts: item.ts, status: item.status, ...d });
    }
    return out.filter((t) => t.edits.length).reverse();
  }, [acts]);
  const files = new Set(turns.flatMap((t) => t.edits.map((e) => e.path))).size;

  return (
    <Panel icon="edit" kicker="Alterações" title={files ? `${files} ${files === 1 ? 'ficheiro mudado' : 'ficheiros mudados'}` : 'Nada mudado'} fill
      desc={`O que ${agent.name} mudou nos ficheiros, pedido a pedido. Toca num ficheiro para ver o antes e o depois.`}>
      <div className="chg">
        {acts && !turns.length && <Empty icon="edit">Ainda não mudou nenhum ficheiro (nos últimos 14 dias).</Empty>}
        {turns.map((t) => (
          <section key={t.key} className="chg-turn">
            <header>
              <span className="chg-ask">{t.ask ? `“${t.ask.length > 110 ? t.ask.slice(0, 110) + '…' : t.ask}”` : 'Trabalho por iniciativa própria'}</span>
              <button className="chg-th" onClick={() => { setThread(agent.id, t.threadId); setUi({ panel: null, chatOpen: true }); }}>
                {threads.find((x) => x.id === t.threadId)?.title || 'conversa'} · {when(t.ts)} <Icon name="arrowRight" size={11} />
              </button>
            </header>
            {t.edits.map((e) => {
              const on = open === e.id;
              const plus = lines(e.after), minus = lines(e.before);
              return (
                <div key={e.id} className={`chg-file ${on ? 'on' : ''} ${e.status === 'error' ? 'bad' : ''}`}>
                  <button className="chg-row" onClick={() => setOpen(on ? null : e.id)}>
                    <Icon name="file" size={14} />
                    <b>{base(e.path)}</b>
                    <span className="chg-dir">{dirOf(e.path, agent.cwd)}</span>
                    {e.status === 'error' ? <em className="chg-err">falhou</em> : (
                      <span className="chg-n">{e.whole ? <i className="add">novo</i> : null}{!!plus && <i className="add">+{plus}</i>}{!!minus && <i className="del">−{minus}</i>}</span>
                    )}
                    <Icon name="chevDown" size={12} className="chg-chev" />
                  </button>
                  {on && (
                    <div className="chg-diff">
                      {!e.before && !e.after && <p className="chg-none">A engine não disse o que mudou. Abre o ficheiro para ver.</p>}
                      {e.before && <pre className="del">{e.before.slice(0, 6000).split('\n').map((l, i) => <span key={i}>{l || ' '}</span>)}</pre>}
                      {e.after && <pre className="add">{e.after.slice(0, 6000).split('\n').map((l, i) => <span key={i}>{l || ' '}</span>)}</pre>}
                      <div className="chg-acts"><button className="btn sm" onClick={() => void openPath(e.path)}>Abrir o ficheiro</button></div>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </Panel>
  );
}
