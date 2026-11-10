// A ficha do agente: definições que se leem como frases. Cada palavra
// destacada é um seletor; as alterações aplicam-se logo, com "Desfazer".
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Agent, ApprovalLevel, Effort, Shape } from '../../../shared/types.ts';
import { pickFolder, revealPath, isDesktop } from '../bridge.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, closeFocus, setUi, useStore } from '../store.ts';

const SHAPES: { id: Shape; name: string }[] = [
  { id: 'laptop', name: 'portátil' }, { id: 'braces', name: 'chavetas' }, { id: 'lens', name: 'lupa' }, { id: 'globe', name: 'globo' },
  { id: 'book', name: 'livro' }, { id: 'doc', name: 'documento' }, { id: 'mail', name: 'carta' }, { id: 'clip', name: 'clipe' },
];
const COLORS = ['#ff8a5c', '#7db4ff', '#7cf0c8', '#c6e86b', '#ff8a94', '#ffb04d', '#b9a6ff', '#f1e7d0'];
const EFFORT: { id: Effort; name: string }[] = [{ id: 'low', name: 'baixo' }, { id: 'medium', name: 'médio' }, { id: 'high', name: 'alto' }, { id: 'max', name: 'máximo' }];
const APPROVAL: { id: ApprovalLevel; name: string; long: string }[] = [
  { id: 'ask', name: 'antes de qualquer ação', long: 'Pergunta-te antes de editar ficheiros ou correr comandos.' },
  { id: 'edits', name: 'só antes de correr comandos', long: 'Edita ficheiros na pasta dele sozinho; pergunta antes de comandos.' },
  { id: 'auto', name: 'nunca — faz tudo sozinho', long: 'Acesso total. Usa só em pastas onde não haja nada a perder.' },
];

const SECTIONS = ['Quem é', 'Com que pensa', 'Onde trabalha', 'O que te pergunta', 'Quando trabalha sozinho'];

export function Sheet({ agent, compact = false }: { agent: Agent; compact?: boolean }) {
  const teams = useStore((s) => s.teams);
  const engines = useStore((s) => s.engines);
  const routines = useStore((s) => s.routines.filter((r) => r.agentId === agent.id));
  const live = useStore((s) => s.live[agent.id]);
  const [history, setHistory] = useState<Partial<Agent>[]>([]);
  const [confirmDel, setConfirmDel] = useState(false);
  const [section, setSection] = useState(0);
  const body = useRef<HTMLDivElement>(null);

  const patch = (p: Partial<Agent>) => {
    const prev = Object.fromEntries(Object.keys(p).map((k) => [k, agent[k as keyof Agent]])) as Partial<Agent>;
    setHistory((h) => [...h.slice(-19), prev]);
    void api('PATCH', `/api/agents/${agent.id}`, p);
  };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    void api('PATCH', `/api/agents/${agent.id}`, last);
  };
  const team = teams.find((t) => t.id === agent.teamId);
  const eng = engines.find((e) => e.id === agent.engine);
  const isChief = !!team && team.chiefId === agent.id;

  const onScroll = () => {
    const el = body.current;
    if (!el) return;
    const hs = [...el.querySelectorAll('section')];
    const i = hs.findIndex((h) => h.offsetTop + h.offsetHeight - el.scrollTop > 80);
    setSection(Math.max(0, i));
  };

  return (
    <section className="sheet">
      <div className="sheet-hero" style={{ ['--tint' as string]: agent.color + '22' }}>
        <span className="sheet-tag">FICHA DO AGENTE</span>
        <Face shape={agent.shape} color={agent.color} size={compact ? 96 : 200} state={live?.state || 'idle'} chief={isChief} />
        <h2>{agent.name}</h2>
        <p>{agent.tagline || agent.role}</p>
        <div className="sheet-pills">
          <span style={{ color: agent.color, background: agent.color + '1a' }}>{eng?.name}</span>
          {team && <span style={{ color: team.color, background: team.color + '1a' }}>{team.name}{isChief ? ' · Chief' : ''}</span>}
          <span>{APPROVAL.find((a) => a.id === agent.approvals)?.id === 'auto' ? 'autónomo' : 'pede aprovação'}</span>
        </div>
        <nav className="sheet-index">
          {SECTIONS.map((s, i) => <button key={s} className={i === section ? 'on' : ''} onClick={() => body.current?.querySelectorAll('section')[i]?.scrollIntoView({ behavior: 'smooth' })}>{s}</button>)}
        </nav>
        {history.length > 0 && <button className="btn sm undo" onClick={undo}><Icon name="undo" size={13} /> Desfazer</button>}
      </div>

      <div className="sheet-body" ref={body} onScroll={onScroll}>
        <section>
          <h3>Quem é</h3>
          <p className="sentence">
            Chama-se <Text value={agent.name} onSave={(name) => name && patch({ name })} />, é <Text value={agent.role} onSave={(role) => patch({ role })} placeholder="o que faz" />
            {!agent.central && <> e está {team ? 'na equipa ' : ''}<Select value={agent.teamId || ''} options={[{ id: '', name: 'sem equipa' }, ...teams.map((t) => ({ id: t.id, name: t.name }))]} onChange={(v) => patch({ teamId: v || null })} /></>}.
          </p>
          {team && !agent.central && (
            <p className="sentence">É {isChief ? <b className="tok static">o Chief</b> : 'um membro'} da equipa{!isChief && <> · <button className="link" onClick={() => void api('PATCH', `/api/teams/${team.id}`, { chiefId: agent.id })}>tornar Chief</button></>}.</p>
          )}
          <p className="sentence">Personalidade: <Text value={agent.tagline} onSave={(tagline) => patch({ tagline })} placeholder="uma frase sobre como é" /></p>
          {!agent.central && (
            <div className="look">
              <div className="look-row">{SHAPES.map((s) => (
                <button key={s.id} className={agent.shape === s.id ? 'on' : ''} onClick={() => patch({ shape: s.id })} title={s.name}>
                  <Face shape={s.id} color={agent.color} size={46} paused />
                </button>
              ))}</div>
              <div className="look-row colors">{COLORS.map((c) => (
                <button key={c} className={agent.color === c ? 'on' : ''} style={{ background: c }} onClick={() => patch({ color: c })} aria-label={`Cor ${c}`} />
              ))}</div>
            </div>
          )}
          <label className="field">
            <span>Instruções — o que deve saber sempre</span>
            <Area value={agent.instructions} onSave={(instructions) => patch({ instructions })} placeholder="Ex.: Trabalha sempre em TypeScript. Antes de terminar, corre os testes." />
          </label>
        </section>

        <section>
          <h3>Com que pensa</h3>
          <p className="sentence">
            Usa o <Select value={agent.engine} options={engines.map((e) => ({ id: e.id, name: e.name + (e.installed ? '' : ' (não instalado)') }))} onChange={(v) => patch({ engine: v as Agent['engine'], model: 'default' })} /> com o modelo{' '}
            <ModelPicker value={agent.model} options={eng?.models || []} onChange={(model) => patch({ model })} />, esforço <Select value={agent.effort} options={EFFORT} onChange={(v) => patch({ effort: v as Effort })} />.
          </p>
          {eng && !eng.installed && <p className="hint warn">O {eng.name} não está instalado neste computador.</p>}
          {eng && <p className="hint">{eng.name} {eng.version ? `v${eng.version}` : ''} · usa a tua própria conta. {eng.signInHint}</p>}
        </section>

        <section>
          <h3>Onde trabalha</h3>
          <p className="sentence">Na pasta <button className="tok mono" onClick={async () => { const p = await pickFolder(agent.cwd); if (p) patch({ cwd: p }); }}>{agent.cwd}</button>{isDesktop && <> · <button className="link" onClick={() => revealPath(agent.cwd)}>abrir</button></>}.</p>
          <p className="hint">Só lê e escreve dentro desta pasta, a menos que lhe dês acesso a mais.</p>
        </section>

        <section>
          <h3>O que te pergunta</h3>
          <p className="sentence">Pede-te aprovação <Select value={agent.approvals} options={APPROVAL} onChange={(v) => patch({ approvals: v as ApprovalLevel })} />.</p>
          <p className={`hint ${agent.approvals === 'auto' ? 'warn' : ''}`}>{APPROVAL.find((a) => a.id === agent.approvals)?.long}</p>
        </section>

        <section>
          <h3>Quando trabalha sozinho</h3>
          <p className="sentence">Tem <button className="tok" onClick={() => setUi({ panel: 'routines' })}>{routines.length ? `${routines.length} ${routines.length === 1 ? 'rotina' : 'rotinas'}` : 'nenhuma rotina'}</button>{routines.length ? '' : ' — trabalho que faz sozinho a horas certas'}.</p>
          <p className="hint">Cada conversa lembra-se do que já foi dito nela; uma conversa nova começa do zero.</p>
        </section>

        {!agent.central && (
          <div className="danger">
            {!confirmDel ? <button className="link danger-link" onClick={() => setConfirmDel(true)}><Icon name="trash" size={13} /> Apagar {agent.name}</button> : (
              <div className="inline-confirm">
                <p>Apagar {agent.name}? As conversas ficam guardadas em disco, mas o agente sai do mapa. A pasta dele não é apagada.</p>
                <div className="card-actions"><button className="btn" onClick={() => setConfirmDel(false)}>Manter</button><button className="btn danger" onClick={() => { void api('DELETE', `/api/agents/${agent.id}`); closeFocus(); }}>Apagar</button></div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Text({ value, onSave, placeholder }: { value: string; onSave: (v: string) => void; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      className="tok input"
      value={v}
      placeholder={placeholder}
      size={Math.max(4, (v || placeholder || '').length + 1)}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onSave(v.trim())}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setV(value); (e.target as HTMLInputElement).blur(); } }}
    />
  );
}

function Area({ value, onSave, placeholder }: { value: string; onSave: (v: string) => void; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <textarea value={v} placeholder={placeholder} rows={4} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} />;
}

function Select<T extends string>({ value, options, onChange }: { value: T; options: { id: T; name: string }[]; onChange: (v: T) => void }) {
  return (
    <span className="tok select">
      {options.find((o) => o.id === value)?.name || value}
      <Icon name="chevDown" size={12} />
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </span>
  );
}

function ModelPicker({ value, options, onChange }: { value: string; options: { id: string; name: string }[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const shown = options.filter((o) => (o.name + o.id).toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  const label: ReactNode = options.find((o) => o.id === value)?.name || value;
  return (
    <span className="model-pick">
      <button className="tok" onClick={() => setOpen((v) => !v)}>{label}<Icon name="chevDown" size={12} /></button>
      {open && (
        <div className="pop" onMouseLeave={() => setOpen(false)}>
          {options.length > 8 && <input autoFocus placeholder="Procurar modelo…" value={q} onChange={(e) => setQ(e.target.value)} />}
          <div className="pop-list">
            {shown.map((o) => <button key={o.id} className={o.id === value ? 'on' : ''} onClick={() => { onChange(o.id); setOpen(false); }}>{o.name}</button>)}
            {!shown.length && <div className="hint">Nenhum modelo encontrado.</div>}
          </div>
        </div>
      )}
    </span>
  );
}
