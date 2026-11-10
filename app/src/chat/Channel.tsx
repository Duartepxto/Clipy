// Canais: conversa de grupo entre ti e vários agentes, na coluna da direita.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Channel, Item } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, closeFocus, loadThread, openAgent, openChannel, setUi, useStore } from '../store.ts';
import { Markdown } from './Markdown.tsx';

const EMPTY: Item[] = [];
const RULE: Record<Channel['rule'], string> = { lead: 'responde o líder', everyone: 'respondem todos', mentions: 'só quem for mencionado' };

export function ChannelColumn({ channel }: { channel: Channel }) {
  const items = useStore((s) => s.items[channel.threadId]) || EMPTY;
  const agents = useStore((s) => s.agents);
  const live = useStore((s) => s.live);
  const sendKey = useStore((s) => s.settings.sendKey);
  const members = channel.memberIds.map((m) => agents.find((a) => a.id === m)).filter((a): a is NonNullable<typeof a> => !!a);
  const working = members.filter((m) => live[m.id]?.runningThreads.length);
  const [text, setText] = useState('');
  const [confirm, setConfirm] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const ta = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { void loadThread(channel.threadId); }, [channel.threadId]);
  useLayoutEffect(() => { const el = scroller.current; if (el) el.scrollTop = el.scrollHeight; }, [items, working.length]);

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    await api('POST', `/api/channels/${channel.id}/post`, { text: t });
  };
  const mention = (name: string) => { setText((v) => `${v}${v && !v.endsWith(' ') ? ' ' : ''}@${name} `); ta.current?.focus(); };

  return (
    <aside className="column" aria-label={`Canal ${channel.name}`}>
      <header className="col-head">
        <span className="chan-badge">#</span>
        <div className="col-title"><b className="col-h">{channel.name}</b><div className="chan-sub">{members.length} agentes · {RULE[channel.rule]}</div></div>
        <button className="icon-btn" title="Apagar canal" onClick={() => setConfirm((v) => !v)}><Icon name="trash" size={15} /></button>
        <button className="icon-btn" title="Fechar" onClick={closeFocus}><Icon name="x" size={15} /></button>
      </header>
      {confirm && (
        <div className="inline-confirm" style={{ margin: '10px 14px 0' }}>
          <p>Apagar o canal #{channel.name}? As conversas privadas de cada agente ficam.</p>
          <div className="card-actions"><button className="btn" onClick={() => setConfirm(false)}>Manter</button><button className="btn danger" onClick={() => { void api('DELETE', `/api/channels/${channel.id}`); closeFocus(); }}>Apagar</button></div>
        </div>
      )}
      <div className="chan-members">
        {members.map((m) => (
          <button key={m.id} title={`${m.name} — ${m.role}`} onClick={() => openAgent(m.id)}><Face shape={m.shape} color={m.color} size={34} state={live[m.id]?.state || 'idle'} paused={!live[m.id]?.runningThreads.length} /></button>
        ))}
      </div>
      <div className="col-body" ref={scroller}>
        {!items.length && (
          <div className="empty-chat">
            <div className="chan-badge big">#</div>
            <h3>#{channel.name}</h3>
            <p>Escreve uma mensagem e {channel.rule === 'everyone' ? 'todos respondem' : channel.rule === 'mentions' ? 'responde quem mencionares com @Nome' : `${members.find((m) => m.id === channel.leadId)?.name || 'o líder'} responde`}. Os agentes também se chamam uns aos outros com @Nome.</p>
          </div>
        )}
        {items.map((it) => {
          if (it.kind === 'user') return <div key={it.id} className="user-msg"><div className="bubble">{it.text}</div></div>;
          if (it.kind === 'text') {
            const a = agents.find((x) => x.id === it.from);
            return (
              <div key={it.id} className="chan-msg">
                {a && <button className="chan-av" onClick={() => openAgent(a.id)}><Face shape={a.shape} color={a.color} size={34} paused /></button>}
                <div><b style={{ color: a?.color }}>{a?.name || 'agente'}</b><Markdown text={it.text} /></div>
              </div>
            );
          }
          return null;
        })}
        {working.length > 0 && (
          <div className="working">
            <div className="stack">{working.map((m) => <Face key={m.id} shape={m.shape} color={m.color} size={28} state="work" />)}</div>
            <span className="shimmer">{working.map((m) => m.name).join(', ')} {working.length === 1 ? 'está a pensar' : 'estão a pensar'}…</span>
          </div>
        )}
      </div>
      <div className="composer-wrap">
        <div className="mention-row">{members.map((m) => <button key={m.id} style={{ color: m.color }} onClick={() => mention(m.name)}>@{m.name}</button>)}</div>
        <div className="composer">
          <textarea ref={ta} rows={1} value={text} placeholder={`Escreve em #${channel.name}…`} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              if (sendKey === 'enter' ? !e.shiftKey : e.ctrlKey || e.metaKey) { e.preventDefault(); void send(); }
            }} />
          <div className="composer-bar"><span className="grow" /><button className="send-btn" disabled={!text.trim()} onClick={() => void send()} aria-label="Enviar"><Icon name="arrowUp" size={16} stroke={2.2} /></button></div>
        </div>
      </div>
    </aside>
  );
}

export function NewChannel() {
  const agents = useStore((s) => s.agents);
  const [name, setName] = useState('');
  const [members, setMembers] = useState<string[]>([]);
  const [rule, setRule] = useState<Channel['rule']>('lead');
  const [lead, setLead] = useState<string>('');
  const [err, setErr] = useState<string | null>(null);
  const toggle = (id: string) => setMembers((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const create = async () => {
    setErr(null);
    try {
      const ch = await api<Channel>('POST', '/api/channels', { name: name.trim() || 'canal', memberIds: members, rule, leadId: lead || members[0] });
      setUi({ newChannel: false });
      openChannel(ch.id);
    } catch (e) { setErr((e as Error).message); }
  };
  return (
    <aside className="column new-agent">
      <header className="col-head"><b className="col-h">Novo canal</b><span className="grow" /><button className="icon-btn" onClick={() => setUi({ newChannel: false })} aria-label="Fechar"><Icon name="x" size={15} /></button></header>
      <div className="col-body pad">
        <label className="field"><span>Nome</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: lançamento" maxLength={32} /></label>
        <div className="field"><span>Quem está no canal (mínimo 2)</span>
          <div className="pick-grid">
            {agents.map((a) => (
              <button key={a.id} className={members.includes(a.id) ? 'on' : ''} style={{ ['--c' as string]: a.color }} onClick={() => toggle(a.id)}>
                <Face shape={a.shape} color={a.color} size={40} paused /><b>{a.name}</b>
              </button>
            ))}
          </div>
        </div>
        <div className="field"><span>Quem responde</span>
          <div className="seg small">{(['lead', 'everyone', 'mentions'] as const).map((r) => <button key={r} className={rule === r ? 'on' : ''} onClick={() => setRule(r)}>{{ lead: 'O líder', everyone: 'Todos', mentions: 'Quem mencionar' }[r]}</button>)}</div>
        </div>
        {rule === 'lead' && members.length > 0 && (
          <label className="field"><span>Líder</span>
            <select value={lead || members[0]} onChange={(e) => setLead(e.target.value)}>{members.map((m) => <option key={m} value={m}>{agents.find((a) => a.id === m)?.name}</option>)}</select>
          </label>
        )}
        {err && <div className="hint warn">{err}</div>}
        <p className="hint">Num canal os agentes vêem as mensagens recentes uns dos outros e podem passar a vez com @Nome (no máximo 4 passagens seguidas).</p>
      </div>
      <div className="col-foot"><button className="btn primary wide" disabled={members.length < 2} onClick={() => void create()}>Criar canal</button></div>
    </aside>
  );
}
