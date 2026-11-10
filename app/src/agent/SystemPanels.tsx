// Painéis dos sistemas novos: Engine, Computador, Browser, Apps, Aprovações,
// Skills, Memória, Voz, Uso, Atividade e Conversas.
import { useEffect, useMemo, useState } from 'react';
import type { Agent, ApprovalLevel, Effort, Item, McpServer } from '../../../shared/types.ts';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { pickFolder } from '../bridge.ts';
import { api, openAgent, setThread, setUi, showArtifact, useStore } from '../store.ts';
import { FilesPanel, ShownPanel } from './Panels.tsx';
import { Sheet } from './Sheet.tsx';

function Row2({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <div className="set-line"><div className="set-line-t"><b>{title}</b>{hint && <span>{hint}</span>}</div><div className="set-line-c">{children}</div></div>;
}

export function PanelHead({ icon, title, sub, children }: { icon: IconName; title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="panel-head">
      <span className="panel-ic"><Icon name={icon} size={15} /></span>
      <b>{title}</b>{sub && <span className="panel-sub">{sub}</span>}
      <span className="grow" />
      {children}
      <button className="icon-btn" onClick={() => setUi({ panel: null })} aria-label="Fechar"><Icon name="x" size={15} /></button>
    </div>
  );
}

const patch = (a: Agent, p: Partial<Agent>) => api('PATCH', `/api/agents/${a.id}`, p);
type Act = { threadId: string; item: Item };
function useActivity(agent: Agent) {
  const [list, setList] = useState<Act[] | null>(null);
  const items = useStore((s) => s.items);
  const running = useStore((s) => s.live[agent.id]?.runningThreads.length || 0);
  useEffect(() => { void api<Act[]>('GET', `/api/agents/${agent.id}/activity`).then(setList).catch(() => setList([])); }, [agent.id, running, items]);
  return list;
}
const when = (t: number) => {
  const s = (Date.now() - t) / 1000;
  return s < 60 ? 'agora' : s < 3600 ? `há ${Math.floor(s / 60)} min` : s < 86400 ? `há ${Math.floor(s / 3600)} h` : new Date(t).toLocaleDateString();
};
const openThread = (agent: Agent, tid: string) => { setThread(agent.id, tid); setUi({ panel: null, chatOpen: true }); };

// ── Engine ──
export function EnginePanel({ agent }: { agent: Agent }) {
  const engines = useStore((s) => s.engines);
  const live = useStore((s) => s.live[agent.id]);
  const eng = engines.find((e) => e.id === agent.engine);
  const [q, setQ] = useState('');
  const models = (eng?.models || []).filter((m) => (m.id + m.name).toLowerCase().includes(q.toLowerCase())).slice(0, 80);
  const ctx = live?.context;
  const pct = ctx?.size ? Math.min(100, (ctx.used / ctx.size) * 100) : 0;
  return (
    <section className="panel">
      <PanelHead icon="sparkle" title="Engine" sub="com que pensa" />
      <div className="sp-body">
        <div className="seg">
          {engines.map((e) => (
            <button key={e.id} className={agent.engine === e.id ? 'on' : ''} disabled={!e.installed} onClick={() => void patch(agent, { engine: e.id, model: 'default' })}>
              <b>{e.name}</b><span>{e.installed ? `v${e.version}` : 'não instalado'}</span>
            </button>
          ))}
        </div>
        <div className="sp-row"><span className="sp-k">Esforço</span>
          <div className="seg small">{(['low', 'medium', 'high', 'max'] as Effort[]).map((x) => <button key={x} className={agent.effort === x ? 'on' : ''} onClick={() => void patch(agent, { effort: x })}>{{ low: 'baixo', medium: 'médio', high: 'alto', max: 'máximo' }[x]}</button>)}</div>
        </div>
        <div className="sp-k">Modelo</div>
        {(eng?.models.length || 0) > 8 && <input className="sp-search" placeholder="Procurar modelo…" value={q} onChange={(e) => setQ(e.target.value)} />}
        <div className="model-list">
          {models.map((m) => <button key={m.id} className={agent.model === m.id ? 'on' : ''} onClick={() => void patch(agent, { model: m.id })}>{m.name}{agent.model === m.id && <Icon name="check" size={13} />}</button>)}
        </div>
        <div className="ctx-meter">
          <div className="ctx-num"><b>{ctx ? `${Math.round(ctx.used / 1000)}k` : '—'}</b><span>{ctx ? `de ${Math.round(ctx.size / 1000)}k tokens de contexto` : 'contexto aparece depois da primeira resposta'}</span></div>
          <div className="bar"><i style={{ width: `${pct}%`, background: pct > 80 ? 'var(--c-amber)' : agent.color }} /></div>
        </div>
        <p className="hint">{eng?.signInHint} Mudar a engine ou o modelo aplica-se à próxima mensagem.</p>
      </div>
    </section>
  );
}

// ── Comandos que o agente correu ──
export function CommandsList({ agent }: { agent: Agent }) {
  const act = useActivity(agent);
  const cmds = (act || []).filter((a) => a.item.kind === 'tool' && a.item.category === 'run').reverse();
  return (
    <section className="panel">
      <div className="sp-body">
        {!cmds.length && <div className="empty-panel"><Icon name="terminal" size={26} /><p>Ainda não correu comandos.</p></div>}
        {cmds.map(({ threadId, item }) => item.kind === 'tool' && (
          <button key={item.id} className="cmd" onClick={() => openThread(agent, threadId)}>
            <span className={`dot ${item.status}`} />
            <code>{(() => { try { return JSON.parse(item.input || '{}').command || item.title; } catch { return item.title; } })()}</code>
            <em>{when(item.ts)}</em>
          </button>
        ))}
      </div>
    </section>
  );
}

// ── Painel com separadores: junta sistemas parecidos num só ──
interface TabDef { id: string; label: string; icon: IconName; render: (a: Agent) => React.ReactNode }
export function TabsPanel({ icon, title, sub, agent, tabs, top }: { icon: IconName; title: string; sub?: string; agent: Agent; tabs: TabDef[]; top?: React.ReactNode }) {
  const [tab, setTab] = useState(tabs[0].id);
  const cur = tabs.find((t) => t.id === tab) || tabs[0];
  return (
    <section className="panel tabs-panel">
      <PanelHead icon={icon} title={title} sub={sub} />
      <div className="subtabs">
        {tabs.map((t) => <button key={t.id} className={t.id === cur.id ? 'on' : ''} onClick={() => setTab(t.id)}><Icon name={t.icon} size={13} />{t.label}</button>)}
      </div>
      {top}
      <div className="embed" key={cur.id}>{cur.render(agent)}</div>
    </section>
  );
}

export const ComputerPanel = ({ agent }: { agent: Agent }) => (
  <TabsPanel icon="terminal" title="Computador" sub="onde trabalha e o que fez nele" agent={agent} top={<ComputerBar agent={agent} />} tabs={[
    { id: 'files', label: 'Ficheiros', icon: 'folder', render: (a) => <FilesPanel agent={a} /> },
    { id: 'cmd', label: 'Comandos', icon: 'terminal', render: (a) => <CommandsList agent={a} /> },
    { id: 'web', label: 'Browser', icon: 'globe', render: (a) => <BrowserPanel agent={a} /> },
  ]} />
);
export const AppsTabsPanel = ({ agent }: { agent: Agent }) => (
  <TabsPanel icon="sliders" title="Apps" sub="o que pode usar" agent={agent} tabs={[
    { id: 'apps', label: 'Apps (MCP)', icon: 'sliders', render: (a) => <AppsPanel agent={a} /> },
    { id: 'skills', label: 'Skills', icon: 'code', render: (a) => <SkillsPanel agent={a} /> },
  ]} />
);
export const ActivityTabsPanel = ({ agent }: { agent: Agent }) => (
  <TabsPanel icon="clipboard" title="Atividade" sub="tudo o que fez e mostrou" agent={agent} tabs={[
    { id: 'act', label: 'Atividade', icon: 'clock', render: (a) => <ActivityPanel agent={a} /> },
    { id: 'threads', label: 'Conversas', icon: 'chat', render: (a) => <ThreadsPanel agent={a} /> },
    { id: 'shown', label: 'Mostrou', icon: 'eye', render: (a) => <ShownPanel agent={a} /> },
    { id: 'usage', label: 'Uso', icon: 'gauge', render: (a) => <UsagePanel agent={a} /> },
  ]} />
);
export const ProfileTabsPanel = ({ agent }: { agent: Agent }) => (
  <TabsPanel icon="users" title="Perfil" sub="quem é e como fala" agent={agent} tabs={[
    { id: 'sheet', label: 'Ficha', icon: 'sliders', render: (a) => <Sheet agent={a} /> },
    { id: 'voice', label: 'Voz', icon: 'chat', render: (a) => <VoicePanel agent={a} /> },
    { id: 'hist', label: 'Histórico', icon: 'undo', render: (a) => <HistoryPanel agent={a} /> },
  ]} />
);

/** Onde trabalha: este computador, na pasta escolhida; e o ecrã ao vivo. */
function ComputerBar({ agent }: { agent: Agent }) {
  const live = useStore((s) => s.live[agent.id]);
  return (
    <div className="comp-bar">
      <span className="comp-where"><Icon name="screen" size={14} /><b>Este computador</b><em className="mono">{agent.cwd}</em></span>
      <button className="btn sm" onClick={async () => { const p = await pickFolder(agent.cwd); if (p) await patch(agent, { cwd: p }); }}>Mudar pasta…</button>
      <button className="btn sm" onClick={async () => { const art = await api<{ id: string }>('POST', `/api/agents/${agent.id}/screen`); showArtifact(art.id); }}>{live?.runningThreads.length ? 'Ver ecrã ao vivo' : 'Ver ecrã'}</button>
    </div>
  );
}

// ── Browser ──
export function BrowserPanel({ agent }: { agent: Agent }) {
  const act = useActivity(agent);
  const web = (act || []).filter((a) => a.item.kind === 'tool' && a.item.category === 'web').reverse();
  const on = agent.web !== false;
  return (
    <section className="panel">
      <PanelHead icon="globe" title="Browser" sub="pesquisa e páginas que abriu">
        <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} title={on ? 'Desligar a web' : 'Ligar a web'} onClick={() => void patch(agent, { web: !on })}><i /></button>
      </PanelHead>
      <div className="sp-body">
        <p className="hint">{on ? `${agent.name} pode pesquisar na web e abrir páginas.` : `${agent.name} não usa a web.`} {agent.engine === 'opencode' && !on && 'No OpenCode isto é pedido nas instruções; para bloquear de vez, usa as permissões do próprio OpenCode.'}</p>
        {!web.length && <div className="empty-panel"><Icon name="globe" size={26} /><p>Ainda não abriu páginas.</p></div>}
        {web.map(({ threadId, item }) => item.kind === 'tool' && (
          <button key={item.id} className="cmd" onClick={() => openThread(agent, threadId)}>
            <Icon name="globe" size={13} /><span>{item.title}</span><em>{when(item.ts)}</em>
          </button>
        ))}
      </div>
    </section>
  );
}

// ── Apps (MCP) ──
export function AppsPanel({ agent }: { agent: Agent }) {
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
    <section className="panel">
      <PanelHead icon="sliders" title="Apps" sub="servidores MCP que este agente pode usar">
        {!form && <button className="btn sm primary" onClick={() => setForm({ name: '', kind: 'stdio', cmd: '', url: '' })}><Icon name="plus" size={13} /> Adicionar</button>}
      </PanelHead>
      <div className="sp-body">
        <div className="app-row builtin"><span className="app-ic"><Icon name="sparkle" size={15} /></span><div><b>Clipy</b><span>mostrar-te coisas, estado no mapa, pedir ajuda a colegas{agent.central ? ', propor equipas' : ''}</span></div><em>sempre</em></div>
        {list.map((s) => (
          <div key={s.name} className="app-row">
            <span className="app-ic"><Icon name={s.type === 'http' ? 'globe' : 'terminal'} size={15} /></span>
            <div><b>{s.name}</b><span className="mono">{s.type === 'http' ? s.url : [s.command, ...s.args].join(' ')}</span></div>
            <button className="icon-btn" title="Remover" onClick={() => void save(list.filter((x) => x.name !== s.name))}><Icon name="trash" size={14} /></button>
          </div>
        ))}
        {form && (
          <div className="routine-form">
            <input placeholder="Nome (ex.: github)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="seg small">
              <button className={form.kind === 'stdio' ? 'on' : ''} onClick={() => setForm({ ...form, kind: 'stdio' })}>Comando local</button>
              <button className={form.kind === 'http' ? 'on' : ''} onClick={() => setForm({ ...form, kind: 'http' })}>URL (HTTP)</button>
            </div>
            {form.kind === 'stdio'
              ? <input className="mono" placeholder="npx -y @modelcontextprotocol/server-github" value={form.cmd} onChange={(e) => setForm({ ...form, cmd: e.target.value })} />
              : <input className="mono" placeholder="https://exemplo.com/mcp" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />}
            <div className="card-actions"><button className="btn primary" onClick={() => void add()}>Adicionar</button><button className="btn ghost" onClick={() => setForm(null)}>Cancelar</button></div>
          </div>
        )}
        <p className="hint">As apps entram em vigor na próxima conversa. Só adiciones servidores em que confias: correm no teu computador.</p>
      </div>
    </section>
  );
}

// ── Aprovações ──
const LEVELS: { id: ApprovalLevel; name: string; long: string }[] = [
  { id: 'ask', name: 'Pede tudo', long: 'Pergunta antes de editar ficheiros ou correr comandos.' },
  { id: 'edits', name: 'Edita sozinho', long: 'Edita na pasta dele sem perguntar; pergunta antes de comandos.' },
  { id: 'auto', name: 'Autónomo', long: 'Faz tudo sozinho. Só para pastas sem nada a perder.' },
];
export function ApprovalsPanel({ agent }: { agent: Agent }) {
  const act = useActivity(agent);
  const reqs = (act || []).filter((a) => a.item.kind === 'approval').reverse();
  return (
    <section className="panel">
      <PanelHead icon="check" title="Aprovações" sub="o que te pergunta" />
      <div className="sp-body">
        <div className="levels">
          {LEVELS.map((l) => (
            <button key={l.id} className={`level ${agent.approvals === l.id ? 'on' : ''} ${l.id}`} onClick={() => void patch(agent, { approvals: l.id })}>
              <b>{l.name}</b><span>{l.long}</span>
            </button>
          ))}
        </div>
        <Row2 title="Pedir antes de contactar outros agentes" hint={`${agent.name} só fala com um colega depois de tu aprovares.`}>
          <button className={`switch ${agent.askPeers ? 'on' : ''}`} role="switch" aria-checked={!!agent.askPeers} onClick={() => void patch(agent, { askPeers: !agent.askPeers })}><i /></button>
        </Row2>
        <div className="sp-k">Sempre permitido · toca para revogar</div>
        {!(agent.alwaysAllow || []).length && <p className="hint">Nada ainda. Quando escolheres “Permitir sempre” num pedido, a ferramenta fica aqui.</p>}
        <div className="allow-list">
          {(agent.alwaysAllow || []).map((t) => (
            <button key={t} className="allow-chip" title="Revogar" onClick={() => void patch(agent, { alwaysAllow: (agent.alwaysAllow || []).filter((x) => x !== t) })}>{t}<Icon name="x" size={11} /></button>
          ))}
        </div>
        <div className="sp-k">Pedidos recentes</div>
        {!reqs.length && <p className="hint">Ainda não pediu nada.</p>}
        {reqs.map(({ threadId, item }) => item.kind === 'approval' && (
          <button key={item.id} className="cmd" onClick={() => openThread(agent, threadId)}>
            <span className={`pill ${item.status}`}>{{ pending: 'à espera', allowed: item.always ? 'sempre' : 'permitido', denied: 'recusado', expired: 'expirou' }[item.status]}</span>
            <span>{item.title}</span><em>{when(item.ts)}</em>
          </button>
        ))}
      </div>
    </section>
  );
}

// ── Skills ──
export function SkillsPanel({ agent }: { agent: Agent }) {
  const [list, setList] = useState<{ name: string; description: string; where: string; path: string }[] | null>(null);
  useEffect(() => { void api<typeof list>('GET', `/api/agents/${agent.id}/skills`).then(setList); }, [agent.id, agent.engine]);
  return (
    <section className="panel">
      <PanelHead icon="code" title="Skills" sub="saberes que a engine carrega quando precisa" />
      <div className="sp-body">
        {list && !list.length && <div className="empty-panel"><Icon name="code" size={26} /><p>Sem skills. Uma skill é uma pasta com um <code>SKILL.md</code> em <code>~/.claude/skills</code> ou em <code>.claude/skills</code> na pasta do agente.</p></div>}
        {list?.map((s) => (
          <div key={s.path} className="app-row"><span className="app-ic"><Icon name="code" size={15} /></span><div><b>{s.name}</b><span>{s.description || 'sem descrição'}</span></div><em>{s.where}</em></div>
        ))}
      </div>
    </section>
  );
}

// ── Memória ──
export function MemoryPanel({ agent }: { agent: Agent }) {
  const [data, setData] = useState<{ file: string; text: string } | null>(null);
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(true);
  useEffect(() => { void api<{ file: string; text: string }>('GET', `/api/agents/${agent.id}/memory`).then((d) => { setData(d); setText(d.text); setSaved(true); }); }, [agent.id, agent.engine, agent.cwd]);
  const save = async () => { await api('PUT', `/api/agents/${agent.id}/memory`, { text }); setSaved(true); };
  return (
    <section className="panel">
      <PanelHead icon="read" title="Memória" sub={data?.file}>
        <button className="btn sm primary" disabled={saved} onClick={() => void save()}>{saved ? 'Guardado' : 'Guardar'}</button>
      </PanelHead>
      <div className="memory">
        <textarea value={text} spellCheck={false} placeholder={`# O que ${agent.name} deve saber sempre\n\n- Factos sobre o projeto\n- Preferências tuas\n- Decisões já tomadas`} onChange={(e) => { setText(e.target.value); setSaved(false); }} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); void save(); } }} />
        <p className="hint">{agent.engine === 'opencode' ? 'O OpenCode' : 'O Claude Code'} lê este ficheiro no início de cada conversa. O próprio agente também o pode atualizar.</p>
      </div>
    </section>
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
    <section className="panel">
      <PanelHead icon="chat" title="Voz" sub="como fala contigo">
        <button className={`switch ${agent.speak ? 'on' : ''}`} role="switch" aria-checked={!!agent.speak} title="Ler respostas em voz alta" onClick={() => void patch(agent, { speak: !agent.speak })}><i /></button>
      </PanelHead>
      <div className="sp-body">
        <p className="hint">{agent.speak ? `${agent.name} lê as respostas em voz alta.` : 'Liga o interruptor para ouvires as respostas.'} As vozes são as do teu sistema; nada sai do computador.</p>
        <div className="model-list tall">
          {sorted.map((v) => (
            <div key={v.name} className={`voice-row ${agent.voice === v.name ? 'on' : ''}`}>
              <button onClick={() => void patch(agent, { voice: v.name })}>{v.name}<em>{v.lang}</em></button>
              <button className="icon-btn" title="Ouvir" onClick={() => test(v.name)}><Icon name="play" size={13} /></button>
            </div>
          ))}
          {!sorted.length && <p className="hint">Este sistema não tem vozes disponíveis.</p>}
        </div>
      </div>
    </section>
  );
}

// ── Uso ──
export function UsagePanel({ agent }: { agent: Agent }) {
  const [u, setU] = useState<{ days: { day: number; turns: number; tokens: number; costUsd: number; ms: number }[]; tools: number } | null>(null);
  useEffect(() => { void api<typeof u>('GET', `/api/agents/${agent.id}/usage`).then(setU); }, [agent.id]);
  const max = Math.max(1, ...(u?.days.map((d) => d.tokens || d.turns * 1000) || [1]));
  const tot = u?.days.reduce((a, d) => ({ t: a.t + d.turns, k: a.k + d.tokens, c: a.c + d.costUsd, ms: a.ms + d.ms }), { t: 0, k: 0, c: 0, ms: 0 });
  const DAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  return (
    <section className="panel">
      <PanelHead icon="gauge" title="Uso" sub="últimos 7 dias" />
      <div className="sp-body">
        <div className="stats">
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
                <span>{DAYS[new Date(d.day).getDay()]}</span>
              </div>
            );
          })}
        </div>
        <p className="hint">Números reportados pela engine. O custo só aparece quando a engine o envia (contas por API); em subscrições conta-se em tokens.</p>
      </div>
    </section>
  );
}

// ── Atividade ──
export function ActivityPanel({ agent }: { agent: Agent }) {
  const act = useActivity(agent);
  const agents = useStore((s) => s.agents);
  const artifacts = useStore((s) => s.artifacts);
  const rows = useMemo(() => (act || []).filter(({ item }) => item.kind !== 'turn' || item.stop === 'error').reverse().slice(0, 150), [act]);
  return (
    <section className="panel">
      <PanelHead icon="users" title="Atividade" sub="tudo o que fez nas últimas duas semanas" />
      <div className="sp-body timeline">
        {act && !rows.length && <div className="empty-panel"><Face shape={agent.shape} color={agent.color} size={70} state="sleep" /><p>Ainda não fez nada.</p></div>}
        {rows.map(({ threadId, item }) => {
          let icon: IconName = 'dots', text = '', tone = '';
          if (item.kind === 'user') { icon = 'chat'; text = `${item.from ? `${item.from} pediu` : 'Pediste'}: ${item.text.slice(0, 120)}`; }
          else if (item.kind === 'tool') { icon = item.category === 'web' ? 'globe' : item.category === 'run' ? 'terminal' : item.category === 'edit' ? 'edit' : item.category === 'read' ? 'read' : 'sparkle'; text = item.title; tone = item.status === 'error' ? 'bad' : ''; }
          else if (item.kind === 'approval') { icon = 'check'; text = `Pediu aprovação: ${item.title}`; tone = item.status === 'pending' ? 'warn' : ''; }
          else if (item.kind === 'artifact') { icon = 'eye'; text = `Mostrou ${artifacts.find((a) => a.id === item.artifactId)?.title || 'algo'}`; }
          else if (item.kind === 'handoff') { icon = 'users'; text = `Pediu a ${agents.find((a) => a.id === item.toAgentId)?.name}: ${item.text.slice(0, 80)}`; }
          else if (item.kind === 'notice') { icon = 'info'; text = item.text.slice(0, 140); tone = 'bad'; }
          else if (item.kind === 'turn') { icon = 'info'; text = 'Parou com um erro'; tone = 'bad'; }
          return (
            <button key={item.id} className={`tl-row ${tone}`} onClick={() => item.kind === 'artifact' ? showArtifact(item.artifactId) : openThread(agent, threadId)}>
              <span className="tl-ic"><Icon name={icon} size={13} /></span><span className="tl-text">{text}</span><em>{when(item.ts)}</em>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ── Conversas ──
export function ThreadsPanel({ agent }: { agent: Agent }) {
  const threads = useStore((s) => s.threads);
  const live = useStore((s) => s.live[agent.id]);
  const [q, setQ] = useState('');
  const mine = threads.filter((t) => t.agentId === agent.id && t.title.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <section className="panel">
      <PanelHead icon="chat" title="Conversas" sub={`${mine.length}`}>
        <button className="btn sm primary" onClick={() => { setThread(agent.id, null); setUi({ panel: null, chatOpen: true }); }}><Icon name="plus" size={13} /> Nova</button>
      </PanelHead>
      <div className="sp-body">
        <input className="sp-search" placeholder="Procurar conversas…" value={q} onChange={(e) => setQ(e.target.value)} />
        {mine.map((t) => (
          <div key={t.id} className="thread-row">
            <button onClick={() => { openAgent(agent.id); openThread(agent, t.id); }}>
              {live?.runningThreads.includes(t.id) ? <span className="spin" /> : <Icon name="chat" size={13} />}
              <b>{t.title}</b>
              <span>{t.origin?.kind === 'routine' ? 'rotina' : t.origin?.kind === 'agent' ? 'de um colega' : ''}</span>
              <em>{when(t.updatedAt)}</em>
            </button>
            <button className="icon-btn" title="Arquivar" onClick={() => void api('PATCH', `/api/threads/${t.id}`, { archived: true })}><Icon name="trash" size={13} /></button>
          </div>
        ))}
        {!mine.length && <p className="hint">Sem conversas.</p>}
      </div>
    </section>
  );
}


// ── Histórico de alterações, com desfazer (como no Orbit) ──
const LABEL: Record<string, string> = {
  name: 'nome', role: 'papel', tagline: 'personalidade', shape: 'forma', color: 'cor', teamId: 'equipa', engine: 'engine', model: 'modelo', effort: 'esforço',
  cwd: 'pasta', instructions: 'instruções', approvals: 'aprovações', voice: 'voz', speak: 'ler em voz alta', web: 'web', mcpServers: 'apps', askPeers: 'pedir antes de contactar',
  alwaysAllow: 'sempre permitido', memory: 'memória',
};
const show = (v: unknown) => { const t = typeof v === 'string' ? v : JSON.stringify(v); return t === undefined || t === 'null' ? '—' : t.length > 38 ? t.slice(0, 37) + '…' : t; };

export function HistoryPanel({ agent }: { agent: Agent }) {
  const [list, setList] = useState<{ id: string; ts: number; text: string; prev?: Record<string, unknown>; next?: Record<string, unknown> }[] | null>(null);
  const reload = () => api<typeof list>('GET', `/api/agents/${agent.id}/history`).then(setList);
  useEffect(() => { void reload(); }, [agent.id, agent]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="panel">
      <PanelHead icon="undo" title="Histórico" sub="todas as alterações às definições deste agente" />
      <div className="sp-body">
        {list && !list.length && <div className="empty-panel"><Icon name="undo" size={26} /><p>Ainda sem alterações. Quando mudares algo na ficha, no engine ou nas aprovações, aparece aqui e podes desfazer.</p></div>}
        {list?.map((e) => (
          <div key={e.id} className="hist-row">
            <div className="hist-t">
              {Object.keys(e.next || {}).filter((k) => k !== 'pos').map((k) => (
                <div key={k}><b>{LABEL[k] || k}</b><span className="old">{show(e.prev?.[k])}</span><Icon name="chevron" size={11} /><span className="new">{show(e.next?.[k])}</span></div>
              ))}
              <em>{when(e.ts)}</em>
            </div>
            <button className="btn sm" onClick={async () => { await api('POST', `/api/agents/${agent.id}/undo`, { entryId: e.id }); void reload(); }}>Desfazer</button>
          </div>
        ))}
      </div>
    </section>
  );
}
