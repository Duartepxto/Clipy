// Painéis dos sistemas do agente, todos com o mesmo kit (ui/kit.tsx): Perfil, Engine,
// Computador, Browser, Apps, Aprovações, Rotinas, Memória e Atividade.
import { useEffect, useMemo, useState } from 'react';
import type { Agent, ApprovalLevel, Effort, Item as ChatItem, McpServer, Routine, Shape } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Confirm, Empty, Field, Item, Panel, Pills, Row, Rows, Sec, Switch, Tiles, Toggle } from '../ui/kit.tsx';
import { isDesktop, pickFolder, revealPath } from '../bridge.ts';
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
  return s < 60 ? 'agora' : s < 3600 ? `há ${Math.floor(s / 60)} min` : s < 86400 ? `há ${Math.floor(s / 3600)} h` : s < 172800 ? 'ontem' : new Date(t).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' });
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
  { id: 'laptop', name: 'portátil' }, { id: 'braces', name: 'chavetas' }, { id: 'lens', name: 'lupa' }, { id: 'globe', name: 'globo' },
  { id: 'book', name: 'livro' }, { id: 'doc', name: 'documento' }, { id: 'mail', name: 'carta' }, { id: 'clip', name: 'clipe' },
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
        <Field label="Nome"><Text value={agent.name} onSave={(name) => name && void patch(agent, { name })} /></Field>
        <Field label="Papel"><Text value={agent.role} placeholder="o que faz" onSave={(role) => void patch(agent, { role })} /></Field>
      </div>
      <Field label="Personalidade"><Text value={agent.tagline} placeholder="uma frase sobre como é" onSave={(tagline) => void patch(agent, { tagline })} /></Field>
      {!agent.central && (
        <Sec label="Equipa">
          <Rows>
            <Row label="Equipa">
              <select className="kp-select" value={agent.teamId || ''} onChange={(e) => void patch(agent, { teamId: e.target.value || null })}>
                <option value="">sem equipa</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Row>
            {team && <Toggle label="Chief da equipa" hint={isChief ? 'Os colegas reportam-lhe a ele; ele responde-te a ti.' : 'Passa a coordenar a equipa e a responder-te por ela.'} on={isChief} onChange={(v) => void api('PATCH', `/api/teams/${team.id}`, { chiefId: v ? agent.id : null })} />}
          </Rows>
        </Sec>
      )}
      {!agent.central && (
        <Sec label="Aspeto">
          <div className="kp-shapes">{SHAPES.map((s) => (
            <button key={s.id} className={agent.shape === s.id ? 'on' : ''} onClick={() => void patch(agent, { shape: s.id })} title={s.name} aria-label={s.name}>
              <Face shape={s.id} color={agent.color} size={40} paused />
            </button>
          ))}</div>
          <div className="kp-colors">{COLORS.map((c) => (
            <button key={c} className={agent.color === c ? 'on' : ''} style={{ background: c }} onClick={() => void patch(agent, { color: c })} aria-label={`Cor ${c}`} />
          ))}</div>
        </Sec>
      )}
      <Sec label="Instruções que segue sempre" aside={<span className="kp-mono" style={{ color: 'var(--c-text-4)' }}>{bytes.toLocaleString()} / 24 000 bytes</span>}>
        <div className="kp-field"><Text area value={agent.instructions} placeholder="Ex.: Trabalha sempre em TypeScript. Antes de terminar, corre os testes." onSave={(instructions) => void patch(agent, { instructions })} /></div>
      </Sec>
      {!agent.central && (
        del ? <Confirm text={`Apagar ${agent.name}? Sai do mapa; as conversas e a pasta dele ficam no disco.`} yes="Apagar" onNo={() => setDel(false)} onYes={() => { void api('DELETE', `/api/agents/${agent.id}`); closeFocus(); }} />
          : <button className="kp-danger" onClick={() => setDel(true)}><Icon name="trash" size={13} />Apagar {agent.name}</button>
      )}
    </>
  );
}

export const ProfileTabsPanel = ({ agent }: { agent: Agent }) => (
  <Panel icon="users" kicker="Perfil" title={agent.role || agent.name} tabs={[
    { id: 'sheet', label: 'Ficha', render: () => <Panel icon="users" kicker="" title=""><ProfileForm agent={agent} /></Panel> },
    { id: 'voice', label: 'Voz', render: () => <VoicePanel agent={agent} /> },
    { id: 'hist', label: 'Histórico', render: () => <HistoryPanel agent={agent} /> },
  ]} />
);

// ── Engine ──
const EFFORT: { id: Effort; label: string }[] = [{ id: 'low', label: 'Baixo' }, { id: 'medium', label: 'Médio' }, { id: 'high', label: 'Alto' }, { id: 'max', label: 'Máximo' }];
export function EnginePanel({ agent }: { agent: Agent }) {
  const engines = useStore((s) => s.engines);
  const eng = engines.find((e) => e.id === agent.engine);
  const [q, setQ] = useState('');
  const models = (eng?.models || []).filter((m) => (m.id + m.name).toLowerCase().includes(q.toLowerCase())).slice(0, 80);
  const model = eng?.models.find((m) => m.id === agent.model)?.name || agent.model;
  return (
    <Panel icon="cpu" kicker="Engine" title={`${eng?.name || agent.engine} · ${model}`} desc="As conversas novas usam esta escolha; uma resposta a meio acaba com o modelo com que começou.">
      <Sec label="Engine">
        <Tiles value={agent.engine} onChange={(v) => void patch(agent, { engine: v as Agent['engine'], model: 'default' })}
          options={engines.map((e) => ({ id: e.id, label: e.name, icon: 'cpu' as IconName, sub: !e.installed ? 'não instalado' : e.signedIn === false ? 'sem sessão' : `v${e.version}` }))} />
        {eng?.signInHint && eng.signedIn === false && <p className="kp-note warn">{eng.signInHint}</p>}
      </Sec>
      <Sec label="Modelo">
        {(eng?.models.length || 0) > 8 && <input className="kp-input" placeholder="Procurar modelo…" value={q} onChange={(e) => setQ(e.target.value)} />}
        <div className="kp-list">
          {models.map((m) => <Item key={m.id} title={m.name} meta={m.id !== m.name ? m.id : undefined} right={agent.model === m.id ? <Icon name="check" size={14} /> : undefined} onClick={() => void patch(agent, { model: m.id })} />)}
          {!models.length && <Empty icon="search">Nenhum modelo com esse nome.</Empty>}
        </div>
      </Sec>
      <Sec label="Esforço">
        <Pills value={agent.effort} options={EFFORT} onChange={(v) => void patch(agent, { effort: v })} />
        <p>Mais esforço pensa mais antes de responder e gasta mais do teu plano.</p>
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
    <Panel icon="screen" kicker="Computador" title="Este computador" desc={`${agent.name} trabalha aqui, só dentro da pasta dele, a menos que lhe dês mais.`}>
      <Rows>
        <Row label="Pasta" hint={<span className="kp-mono">{agent.cwd}</span>}>
          <button className="btn sm" onClick={async () => { const p = await pickFolder(agent.cwd); if (p) await patch(agent, { cwd: p }); }}>Mudar…</button>
          {isDesktop && <button className="btn sm ghost" onClick={() => revealPath(agent.cwd)}>Abrir</button>}
        </Row>
        <Toggle label="Pode usar a web" hint="Pesquisar e abrir páginas." on={agent.web !== false} onChange={(v) => void patch(agent, { web: v })} />
        <Row label="Ecrã" hint={live?.runningThreads.length ? 'Está a trabalhar agora.' : 'Uma imagem do ecrã deste computador.'}>
          <button className="btn sm" onClick={async () => { const art = await api<{ id: string }>('POST', `/api/agents/${agent.id}/screen`); showArtifact(art.id); }}>Ver ecrã</button>
        </Row>
      </Rows>
      <Sec label="Últimos comandos" aside={cmds.length ? <button className="kp-link" onClick={() => setUi({ panel: 'term' })}>Ver todos</button> : undefined}>
        {!cmds.length && <p>Ainda não correu comandos.</p>}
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
      {act && !cmds.length && <Empty icon="terminal">Ainda não correu comandos.</Empty>}
      {cmds.map(({ threadId, item }) => item.kind === 'tool' && (
        <Item key={item.id} tone={item.status === 'error' ? 'bad' : undefined} icon={<Icon name="terminal" size={14} />} title={<span className="kp-mono">{cmdOf(item)}</span>} right={when(item.ts)} onClick={() => openThread(agent, threadId)} />
      ))}
    </div>
  );
}

// ── Browser (ferramenta viva) ──
export function BrowserPanel({ agent }: { agent: Agent }) {
  const act = useActivity(agent);
  const web = (act || []).filter((a) => a.item.kind === 'tool' && a.item.category === 'web').reverse();
  const on = agent.web !== false;
  return (
    <Panel icon="globe" kicker="Browser" title={on ? 'Pode usar a web' : 'Sem web'} actions={<Switch on={on} onChange={(v) => void patch(agent, { web: v })} label="Usar a web" />}
      desc={on ? 'Pesquisas e páginas que abriu, da mais recente para a mais antiga.' : `${agent.name} não pesquisa nem abre páginas.`}>
      <div className="kp-list">
        {act && !web.length && <Empty icon="globe">Ainda não abriu páginas.</Empty>}
        {web.map(({ threadId, item }) => item.kind === 'tool' && (
          <Item key={item.id} icon={<Icon name="globe" size={14} />} title={item.title} right={when(item.ts)} onClick={() => openThread(agent, threadId)} />
        ))}
      </div>
    </Panel>
  );
}

// ── Apps e skills ──
function AppsList({ agent }: { agent: Agent }) {
  const list = agent.mcpServers || [];
  const [form, setForm] = useState<{ name: string; kind: 'stdio' | 'http'; cmd: string; url: string } | null>(null);
  const save = (next: McpServer[]) => patch(agent, { mcpServers: next });
  const add = async () => {
    if (!form?.name.trim()) return;
    const name = form.name.trim().replace(/[^\w-]/g, '-');
    const s: McpServer = form.kind === 'http'
      ? { name, type: 'http', url: form.url.trim() }
      : { name, type: 'stdio', command: form.cmd.trim().split(/\s+/)[0], args: form.cmd.trim().split(/\s+/).slice(1) };
    await save([...list.filter((x) => x.name !== name), s]);
    setForm(null);
  };
  return (
    <Panel icon="sliders" kicker="" title="" actions={!form && <button className="btn sm" onClick={() => setForm({ name: '', kind: 'stdio', cmd: '', url: '' })}><Icon name="plus" size={13} />Adicionar app</button>}>
      {form && (
        <Sec label="Nova app">
          <Field label="Nome"><input value={form.name} placeholder="github" onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Pills value={form.kind} options={[{ id: 'stdio', label: 'Comando local' }, { id: 'http', label: 'Endereço (HTTP)' }]} onChange={(kind) => setForm({ ...form, kind })} />
          {form.kind === 'stdio'
            ? <Field label="Comando"><input className="mono" placeholder="npx -y @modelcontextprotocol/server-github" value={form.cmd} onChange={(e) => setForm({ ...form, cmd: e.target.value })} /></Field>
            : <Field label="Endereço"><input className="mono" placeholder="https://exemplo.com/mcp" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} /></Field>}
          <div className="kp-actions"><button className="btn sm ghost" onClick={() => setForm(null)}>Cancelar</button><button className="btn sm primary" onClick={() => void add()}>Adicionar</button></div>
        </Sec>
      )}
      <div className="kp-list">
        <Item icon={<Icon name="sparkle" size={14} />} title="Clipy" meta={`mostrar-te coisas, estado no mapa, pedir ajuda a colegas${agent.central ? ', propor equipas' : ''}`} right="sempre" />
        {list.map((s) => (
          <Item key={s.name} icon={<Icon name={s.type === 'http' ? 'globe' : 'terminal'} size={14} />} title={s.name} meta={<span className="kp-mono">{s.type === 'http' ? s.url : [s.command, ...s.args].join(' ')}</span>}
            right={<button className="icon-btn" title="Remover" onClick={() => void save(list.filter((x) => x.name !== s.name))}><Icon name="trash" size={14} /></button>} />
        ))}
      </div>
      <p className="kp-note">Correm no teu computador: só adiciones apps em que confias. Entram na próxima conversa.</p>
    </Panel>
  );
}
function SkillsList({ agent }: { agent: Agent }) {
  const [list, setList] = useState<{ name: string; description: string; where: string; path: string }[] | null>(null);
  useEffect(() => { void api<typeof list>('GET', `/api/agents/${agent.id}/skills`).then(setList); }, [agent.id, agent.engine]);
  return (
    <Panel icon="code" kicker="" title="">
      <div className="kp-list">
        {list && !list.length && <Empty icon="code">Uma skill é uma pasta com um SKILL.md em ~/.claude/skills ou em .claude/skills na pasta do agente.</Empty>}
        {list?.map((s) => <Item key={s.path} icon={<Icon name="code" size={14} />} title={s.name} meta={s.description || 'sem descrição'} right={s.where} />)}
      </div>
    </Panel>
  );
}
export const AppsTabsPanel = ({ agent }: { agent: Agent }) => {
  const n = (agent.mcpServers || []).length;
  return (
    <Panel icon="sliders" kicker="Apps" title={n ? `${n + 1} apps` : 'Só as do Clipy'} tabs={[
      { id: 'apps', label: 'Apps', render: () => <AppsList agent={agent} /> },
      { id: 'skills', label: 'Skills', render: () => <SkillsList agent={agent} /> },
    ]} />
  );
};

// ── Aprovações ──
const LEVELS: { id: ApprovalLevel; label: string; icon: IconName; long: string; tone?: 'danger' }[] = [
  { id: 'ask', label: 'Pede tudo', icon: 'shieldCheck', long: 'Pergunta-te antes de editar ficheiros ou correr comandos.' },
  { id: 'edits', label: 'Edita sozinho', icon: 'shieldPen', long: 'Edita na pasta dele sem perguntar; pergunta antes de correr comandos.' },
  { id: 'auto', label: 'Autónomo', icon: 'wand', long: 'Faz tudo sozinho. Só em pastas onde não haja nada a perder.', tone: 'danger' },
];
export function ApprovalsPanel({ agent }: { agent: Agent }) {
  const act = useActivity(agent);
  const reqs = (act || []).filter((a) => a.item.kind === 'approval').reverse().slice(0, 30);
  const lvl = LEVELS.find((l) => l.id === agent.approvals) || LEVELS[0];
  const allow = agent.alwaysAllow || [];
  return (
    <Panel icon="shield" kicker="Aprovações" title={lvl.label}>
      <Sec label="Nível">
        <Tiles value={agent.approvals} options={LEVELS} onChange={(v) => void patch(agent, { approvals: v })} />
        <p className={agent.approvals === 'auto' ? 'kp-note warn' : ''}>{lvl.long}</p>
      </Sec>
      <Rows>
        <Toggle label="Perguntar antes de falar com colegas" on={!!agent.askPeers} onChange={(v) => void patch(agent, { askPeers: v })} />
        <Row label="Sempre permitido">{allow.length ? `${allow.length} ${allow.length === 1 ? 'ferramenta' : 'ferramentas'}` : 'nada'}</Row>
      </Rows>
      {!!allow.length && (
        <Sec label="Toca para revogar">
          <div className="kp-chips">{allow.map((t) => <button key={t} className="kp-chip" onClick={() => void patch(agent, { alwaysAllow: allow.filter((x) => x !== t) })}>{t}<Icon name="x" size={11} /></button>)}</div>
        </Sec>
      )}
      <Sec label="Pedidos recentes">
        {act && !reqs.length && <p>Ainda não pediu nada.</p>}
        <div className="kp-list">{reqs.map(({ threadId, item }) => item.kind === 'approval' && (
          <Item key={item.id} tone={item.status === 'pending' ? 'warn' : item.status === 'denied' ? 'bad' : 'good'}
            icon={<Icon name={item.status === 'denied' ? 'x' : item.status === 'pending' ? 'clock' : 'check'} size={14} />}
            title={item.title} meta={{ pending: 'à espera de ti', allowed: item.always ? 'permitido sempre' : 'permitido', denied: 'recusado', expired: 'expirou' }[item.status]} right={when(item.ts)} onClick={() => openThread(agent, threadId)} />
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
  const file = data?.file.split(/[\\/]/).pop() || 'AGENTS.md';
  return (
    <Panel icon="read" kicker="Memória" title={lines ? `${lines} ${lines === 1 ? 'nota' : 'notas'}` : 'Nada guardado ainda'}
      desc={`${agent.engine === 'opencode' ? 'O OpenCode' : 'O Claude Code'} lê ${file} no início de cada conversa; ${agent.name} também o atualiza.`}
      actions={<button className="btn sm primary" disabled={saved} onClick={() => void save()}>{saved ? 'Guardado' : 'Guardar'}</button>}>
      <textarea className="kp-code" value={text} spellCheck={false} placeholder={`# O que ${agent.name} deve saber sempre\n\n- Factos sobre o projeto\n- Preferências tuas\n- Decisões já tomadas`}
        onChange={(e) => { setText(e.target.value); setSaved(false); }} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); void save(); } }} />
    </Panel>
  );
}

// ── Rotinas ──
export const DAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
export function nextRunAt(r: Routine): number | null {
  if (!r.enabled) return null;
  const t = Date.now();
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
export function RoutinesPanel({ agent }: { agent: Agent }) {
  const routines = useStore((s) => s.routines.filter((r) => r.agentId === agent.id));
  const [draft, setDraft] = useState<{ title: string; prompt: string; kind: 'daily' | 'interval' | 'once'; time: string; minutes: number; days: number[]; at: string } | null>(null);
  const save = async () => {
    if (!draft?.prompt.trim()) return;
    await api('POST', '/api/routines', {
      agentId: agent.id, title: draft.title || draft.prompt.slice(0, 40), prompt: draft.prompt,
      schedule: draft.kind === 'daily' ? { kind: 'daily', time: draft.time, days: draft.days } : draft.kind === 'once' ? { kind: 'once', at: new Date(draft.at).getTime() || Date.now() + 3_600_000 } : { kind: 'interval', minutes: draft.minutes },
    });
    setDraft(null);
  };
  const on = routines.filter((r) => r.enabled).length;
  return (
    <Panel icon="clock" kicker="Rotinas" title={routines.length ? `${on} de ${routines.length} ligadas` : 'Nenhuma rotina'}
      desc={`Trabalho que ${agent.name} faz sozinho a horas certas. Cada vez começa uma conversa nova.`}
      actions={!draft && <button className="btn sm" onClick={() => setDraft({ title: '', prompt: '', kind: 'daily', time: '09:00', minutes: 60, days: [1, 2, 3, 4, 5], at: new Date(Date.now() + 3_600_000).toISOString().slice(0, 16) })}><Icon name="plus" size={13} />Nova rotina</button>}>
      {draft && (
        <Sec label="Nova rotina">
          <Field label="Nome"><input value={draft.title} placeholder="Resumo da manhã" onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
          <Field label="O que faz"><textarea rows={3} value={draft.prompt} placeholder={`O que ${agent.name} deve fazer…`} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} /></Field>
          <Pills value={draft.kind} options={[{ id: 'daily', label: 'Todos os dias' }, { id: 'interval', label: 'De tempos a tempos' }, { id: 'once', label: 'Uma vez' }]} onChange={(kind) => setDraft({ ...draft, kind })} />
          {draft.kind === 'once' && <Field label="Quando"><input type="datetime-local" value={draft.at} onChange={(e) => setDraft({ ...draft, at: e.target.value })} /></Field>}
          {draft.kind === 'interval' && <Field label="A cada (minutos)"><input type="number" min={5} step={5} value={draft.minutes} onChange={(e) => setDraft({ ...draft, minutes: Number(e.target.value) })} /></Field>}
          {draft.kind === 'daily' && (
            <div className="kp-split">
              <Field label="Hora"><input type="time" value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })} /></Field>
              <Field label="Dias"><div className="kp-days">{DAYS.map((d, i) => <button key={i} className={draft.days.includes(i) ? 'on' : ''} onClick={() => setDraft({ ...draft, days: draft.days.includes(i) ? draft.days.filter((x) => x !== i) : [...draft.days, i] })}>{d}</button>)}</div></Field>
            </div>
          )}
          <div className="kp-actions"><button className="btn sm ghost" onClick={() => setDraft(null)}>Cancelar</button><button className="btn sm primary" onClick={() => void save()}>Guardar</button></div>
        </Sec>
      )}
      {!routines.length && !draft && <Empty icon="clock">Por exemplo: “todas as manhãs, resume os emails” ou “a cada hora, vê se o site está no ar”.</Empty>}
      {!!routines.length && (
        <Rows>{routines.map((r) => {
          const w = r.schedule.kind === 'once' ? `uma vez · ${new Date(r.schedule.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
            : r.schedule.kind === 'daily' ? `${r.schedule.days && r.schedule.days.length < 7 ? r.schedule.days.map((d) => DAYS[d]).join(' ') : 'todos os dias'} às ${r.schedule.time}` : `a cada ${r.schedule.minutes} min`;
          const next = nextRunAt(r);
          return (
            <Row key={r.id} label={r.title} hint={`${w}${next ? ` · próxima ${new Date(next).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}${r.lastRunAt ? '' : ' · ainda não correu'}`}>
              <button className="btn sm ghost" onClick={() => void api('POST', `/api/routines/${r.id}/run`)}>Correr</button>
              <Switch on={r.enabled} onChange={(v) => void api('PATCH', `/api/routines/${r.id}`, { enabled: v })} label="Ligada" />
              <button className="icon-btn" title="Apagar" onClick={() => void api('DELETE', `/api/routines/${r.id}`)}><Icon name="trash" size={14} /></button>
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
    const u = new SpeechSynthesisUtterance(`Olá, eu sou ${agent.name}. ${agent.tagline || ''}`);
    const v = voices.find((x) => x.name === (name ?? agent.voice));
    if (v) { u.voice = v; u.lang = v.lang; }
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  };
  const sorted = [...voices].sort((a, b) => Number(b.lang.startsWith('pt')) - Number(a.lang.startsWith('pt')) || a.name.localeCompare(b.name));
  return (
    <Panel icon="mic" kicker="" title="">
      <Rows><Toggle label="Ler as respostas em voz alta" hint="Vozes do teu sistema; nada sai do computador." on={!!agent.speak} onChange={(v) => void patch(agent, { speak: v })} /></Rows>
      <Sec label="Voz">
        {!sorted.length && <p>Este sistema não tem vozes disponíveis.</p>}
        <div className="kp-list">{sorted.map((v) => (
          <Item key={v.name} title={v.name} meta={v.lang} onClick={() => void patch(agent, { voice: v.name })}
            right={<>{agent.voice === v.name && <Icon name="check" size={14} />}<span role="button" tabIndex={0} className="icon-btn" title="Ouvir" onClick={(e) => { e.stopPropagation(); test(v.name); }}><Icon name="play" size={12} /></span></>} />
        ))}</div>
      </Sec>
    </Panel>
  );
}

// ── Histórico de alterações, com desfazer ──
const LABEL: Record<string, string> = {
  name: 'nome', role: 'papel', tagline: 'personalidade', shape: 'forma', color: 'cor', teamId: 'equipa', engine: 'engine', model: 'modelo', effort: 'esforço',
  cwd: 'pasta', instructions: 'instruções', approvals: 'aprovações', voice: 'voz', speak: 'ler em voz alta', web: 'web', mcpServers: 'apps', askPeers: 'perguntar antes de falar com colegas',
  alwaysAllow: 'sempre permitido', memory: 'memória',
};
const show = (v: unknown) => { const t = typeof v === 'string' ? v : JSON.stringify(v); return t === undefined || t === 'null' ? '—' : t.length > 38 ? t.slice(0, 37) + '…' : t; };
export function HistoryPanel({ agent }: { agent: Agent }) {
  const [list, setList] = useState<{ id: string; ts: number; text: string; prev?: Record<string, unknown>; next?: Record<string, unknown> }[] | null>(null);
  const reload = () => api<typeof list>('GET', `/api/agents/${agent.id}/history`).then(setList);
  useEffect(() => { void reload(); }, [agent.id, agent]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Panel icon="undo" kicker="" title="">
      {list && !list.length && <Empty icon="undo">Quando mudares alguma coisa neste agente, fica aqui e podes desfazer.</Empty>}
      {!!list?.length && (
        <Rows>{list.map((e) => (
          <Row key={e.id} label={Object.keys(e.next || {}).filter((k) => k !== 'pos').map((k) => LABEL[k] || k).join(', ')}
            hint={<>{Object.keys(e.next || {}).filter((k) => k !== 'pos').map((k) => <span key={k} className="kp-diff"><s>{show(e.prev?.[k])}</s> → <b>{show(e.next?.[k])}</b></span>)}<span className="kp-mono"> · {when(e.ts)}</span></>}>
            <button className="btn sm ghost" onClick={async () => { await api('POST', `/api/agents/${agent.id}/undo`, { entryId: e.id }); void reload(); }}>Desfazer</button>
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
      {act && !rows.length && <Empty icon="clock">Ainda não fez nada.</Empty>}
      <div className="kp-list">{rows.map(({ threadId, item }) => {
        let icon: IconName = 'dots', text = '', tone: 'bad' | 'warn' | undefined;
        if (item.kind === 'user') { icon = 'chat'; text = `${item.from ? `${item.from} pediu` : 'Pediste'}: ${item.text.slice(0, 120)}`; }
        else if (item.kind === 'tool') { icon = item.category === 'web' ? 'globe' : item.category === 'run' ? 'terminal' : item.category === 'edit' ? 'edit' : item.category === 'read' ? 'read' : 'sparkle'; text = item.title; tone = item.status === 'error' ? 'bad' : undefined; }
        else if (item.kind === 'approval') { icon = 'shield'; text = `Pediu aprovação: ${item.title}`; tone = item.status === 'pending' ? 'warn' : undefined; }
        else if (item.kind === 'artifact') { icon = 'eye'; text = `Mostrou ${artifacts.find((a) => a.id === item.artifactId)?.title || 'algo'}`; }
        else if (item.kind === 'handoff') { icon = 'users'; text = `Pediu a ${agents.find((a) => a.id === item.toAgentId)?.name}: ${item.text.slice(0, 80)}`; }
        else if (item.kind === 'notice') { icon = 'info'; text = item.text.slice(0, 140); tone = 'bad'; }
        else if (item.kind === 'turn') { icon = 'info'; text = 'Parou com um erro'; tone = 'bad'; }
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
    <Panel icon="chat" kicker="" title="" actions={<button className="btn sm" onClick={() => { setThread(agent.id, null); setUi({ panel: null, chatOpen: true }); }}><Icon name="plus" size={13} />Nova conversa</button>}>
      <input className="kp-input" placeholder="Procurar conversas…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="kp-list">
        {mine.map((t) => (
          <Item key={t.id} icon={live?.runningThreads.includes(t.id) ? <span className="spin" /> : <Icon name="chat" size={14} />} title={t.title}
            meta={t.origin?.kind === 'routine' ? 'rotina' : t.origin?.kind === 'agent' ? 'de um colega' : undefined}
            right={<>{when(t.updatedAt)}<span role="button" tabIndex={0} className="icon-btn" title="Arquivar" onClick={(e) => { e.stopPropagation(); void api('PATCH', `/api/threads/${t.id}`, { archived: true }); }}><Icon name="trash" size={13} /></span></>}
            onClick={() => { openAgent(agent.id); openThread(agent, t.id); }} />
        ))}
        {!mine.length && <Empty icon="chat">Sem conversas.</Empty>}
      </div>
    </Panel>
  );
}
function ShownList({ agent }: { agent: Agent }) {
  const list = useStore((s) => s.artifacts.filter((a) => a.agentId === agent.id).sort((a, b) => b.createdAt - a.createdAt));
  const seen = useStore((s) => s.ui.seen);
  return (
    <Panel icon="eye" kicker="" title="">
      {!list.length && <Empty icon="eye">Quando {agent.name} te quiser mostrar uma página, um documento ou o ecrã, aparece aqui e no mapa.</Empty>}
      <div className="kp-list">{list.map((a) => (
        <Item key={a.id} icon={<Icon name={a.kind === 'screen' ? 'screen' : a.kind === 'url' ? 'globe' : 'file'} size={14} />} title={<>{a.title}{!seen[a.id] && <i className="new-dot" />}</>}
          meta={a.note || a.path || a.url || 'ecrã'} right={when(a.createdAt)} onClick={() => showArtifact(a.id)} />
      ))}</div>
    </Panel>
  );
}
function UsageView({ agent }: { agent: Agent }) {
  const [u, setU] = useState<{ days: { day: number; turns: number; tokens: number; costUsd: number; ms: number }[]; tools: number } | null>(null);
  useEffect(() => { void api<typeof u>('GET', `/api/agents/${agent.id}/usage`).then(setU); }, [agent.id]);
  const max = Math.max(1, ...(u?.days.map((d) => d.tokens || d.turns * 1000) || [1]));
  const tot = u?.days.reduce((a, d) => ({ t: a.t + d.turns, k: a.k + d.tokens, c: a.c + d.costUsd }), { t: 0, k: 0, c: 0 });
  const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  return (
    <Panel icon="gauge" kicker="" title="">
      <div className="kp-stats">
        <div><b>{tot?.t ?? '—'}</b><span>respostas</span></div>
        <div><b>{tot ? `${Math.round(tot.k / 1000)}k` : '—'}</b><span>tokens</span></div>
        <div><b>{tot?.c ? `$${tot.c.toFixed(2)}` : '—'}</b><span>custo reportado</span></div>
        <div><b>{u?.tools ?? '—'}</b><span>ferramentas</span></div>
      </div>
      <div className="bars">
        {u?.days.map((d) => {
          const v = d.tokens || d.turns * 1000;
          return (
            <div key={d.day} className="bar-col" title={`${d.turns} respostas · ${Math.round(d.tokens / 1000)}k tokens`}>
              <i style={{ height: `${Math.max(2, (v / max) * 100)}%`, background: agent.color }} />
              <span>{WD[new Date(d.day).getDay()]}</span>
            </div>
          );
        })}
      </div>
      <p className="kp-note">Números da engine. O custo só aparece quando a engine o envia (contas por API).</p>
    </Panel>
  );
}
export const ActivityTabsPanel = ({ agent }: { agent: Agent }) => {
  const n = useStore((s) => s.threads.filter((t) => t.agentId === agent.id).length);
  return (
    <Panel icon="clipboard" kicker="Atividade" title={`${n} ${n === 1 ? 'conversa' : 'conversas'}`} tabs={[
      { id: 'act', label: 'O que fez', render: () => <ActivityList agent={agent} /> },
      { id: 'threads', label: 'Conversas', render: () => <ThreadsList agent={agent} /> },
      { id: 'shown', label: 'Mostrou-te', render: () => <ShownList agent={agent} /> },
      { id: 'usage', label: 'Uso · 7 dias', render: () => <UsageView agent={agent} /> },
    ]} />
  );
};
