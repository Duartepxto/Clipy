// Definições gerais (como no Orbit): abrem no palco, nunca por cima do mapa.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PhoneAccess, Settings, ThemeId } from '../../../shared/types.ts';
import { desktop, isDesktop, isMac, openPath } from '../bridge.ts';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { api, setUi, useStore } from '../store.ts';
import { startTour } from './Tour.tsx';

const patch = (p: Partial<Settings>) => api('PATCH', '/api/settings', p);

function Row({ title, hint, children, stack }: { title: string; hint?: string; children: ReactNode; stack?: boolean }) {
  return (
    <div className={`set-line ${stack ? 'stack' : ''}`}>
      <div className="set-line-t"><b>{title}</b>{hint && <span>{hint}</span>}</div>
      <div className="set-line-c">{children}</div>
    </div>
  );
}
function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}><i /></button>;
}
function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; name: string }[]; onChange: (v: T) => void }) {
  return <div className="seg small">{options.map((o) => <button key={o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>{o.name}</button>)}</div>;
}

const THEMES: { id: ThemeId; name: string; sub: string; colors: [string, string, string] }[] = [
  { id: 'brasa', name: 'Brasa', sub: 'o original, quente e escuro', colors: ['#0f0e0c', '#2a2823', '#ffb04d'] },
  { id: 'noite', name: 'Noite estrelada', sub: 'azul profundo com estrelas', colors: ['#070b1a', '#1e2b5e', '#ffc46b'] },
  { id: 'por-do-sol', name: 'Pôr do sol', sub: 'laranja, rosa e roxo', colors: ['#170c17', '#ff7a3d', '#ff4f7a'] },
  { id: 'aurora', name: 'Aurora', sub: 'verdes e turquesas', colors: ['#05100f', '#29f2a6', '#6a5cff'] },
  { id: 'oceano', name: 'Oceano', sub: 'azuis-petróleo e bolhas', colors: ['#04121c', '#16415c', '#5fd0f0'] },
];

const SECTIONS: { id: string; label: string; icon: IconName }[] = [
  { id: 'aparencia', label: 'Aparência', icon: 'sparkle' },
  { id: 'chat', label: 'Chat e avisos', icon: 'chat' },
  { id: 'dados', label: 'Dados e cópias', icon: 'folder' },
  { id: 'telemovel', label: 'Telemóvel', icon: 'phone' },
  { id: 'ajuda', label: 'Ajuda e sobre', icon: 'info' },
];

/**
 * A página da roda no canto: aparência e tudo o que não pertence a um agente.
 * As preferências úteis (nome, engines, chaves) ficam no Clipy; cada agente
 * tem as suas próprias definições à volta dele.
 */
export function AppearancePage() {
  const [cur, setCur] = useState('aparencia');
  const body = useRef<HTMLDivElement>(null);
  const startTab = useStore((s) => s.ui.settingsTab);
  const go = (id: string) => { setCur(id); body.current?.querySelector(`#sec-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  useEffect(() => { const t = SECTIONS.find((x) => x.id === startTab); if (t && t.id !== 'aparencia') setTimeout(() => go(t.id), 120); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const onScroll = () => {
    const el = body.current;
    if (!el) return;
    const secs = SECTIONS.map((x) => el.querySelector(`#sec-${x.id}`) as HTMLElement | null);
    let idx = 0;
    secs.forEach((e, i) => { if (e && e.offsetTop - el.scrollTop < 140) idx = i; });
    setCur(SECTIONS[idx].id);
  };
  return (
    <div className="stage-slot settings-slot" style={{ right: 0 }}>
      <section className="settings-page appearance">
        <nav className="set-nav">
          <div className="set-nav-h">Definições</div>
          {SECTIONS.map((x) => <button key={x.id} className={cur === x.id ? 'on' : ''} onClick={() => go(x.id)}><Icon name={x.icon} size={15} />{x.label}</button>)}
          <p className="hint set-nav-note">As preferências dos agentes estão no Clipy e em cada agente, à volta dele.</p>
        </nav>
        <div className="set-body" ref={body} onScroll={onScroll}>
          <button className="icon-btn set-x" onClick={() => setUi({ settings: false })} aria-label="Fechar"><Icon name="x" size={16} /></button>
          <section id="sec-aparencia" className="set-sec"><h2 className="set-h">Aparência</h2><p className="set-lead">Escolhe o céu por trás dos teus agentes.</p><Visual /></section>
          <section id="sec-chat" className="set-sec"><h2 className="set-h">Chat e avisos</h2><ChatAvisos /></section>
          <section id="sec-dados" className="set-sec"><h2 className="set-h">Dados e cópias</h2><p className="set-lead">Tudo fica no teu computador.</p><Uso /><Atividade /><Copias /></section>
          <section id="sec-telemovel" className="set-sec"><h2 className="set-h">Telemóvel</h2><Telemovel /></section>
          <section id="sec-ajuda" className="set-sec"><h2 className="set-h">Ajuda e sobre</h2><Sobre /></section>
        </div>
      </section>
    </div>
  );
}

export function Perfil() {
  const profile = useStore((s) => s.profile);
  const s = useStore((s) => s.settings);
  const [name, setName] = useState(profile.name);
  const [about, setAbout] = useState(s.aboutMe);
  return (
    <>
      <h3 className="set-sub">Perfil</h3>
      <p className="set-lead">O que os teus agentes sabem sobre ti.</p>
      <Row title="O teu nome" hint="Como os agentes te tratam."><input className="set-input" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== profile.name && void api('PATCH', '/api/profile', { name })} /></Row>
      <Row title="Sobre ti" hint="Vai no contexto de todos os agentes: profissão, preferências, língua, como gostas de ser tratado." stack>
        <textarea className="set-area" rows={6} value={about} placeholder="Ex.: Sou designer e programador em Lisboa. Gosto de respostas curtas e diretas, em português de Portugal." onChange={(e) => setAbout(e.target.value)} onBlur={() => about !== s.aboutMe && void patch({ aboutMe: about })} />
      </Row>
    </>
  );
}

export function Geral() {
  const s = useStore((s) => s.settings);
  const engines = useStore((s) => s.engines);
  return (
    <>
      <h3 className="set-sub">Geral</h3>
      <p className="set-lead">Como a app e os agentes novos se comportam.</p>
      <Row title="Engine dos agentes novos"><Seg value={s.defaultEngine} options={engines.map((e) => ({ id: e.id, name: e.name }))} onChange={(v) => void patch({ defaultEngine: v })} /></Row>
      <Row title="Esforço dos agentes novos"><Seg value={s.defaultEffort} options={[{ id: 'low', name: 'baixo' }, { id: 'medium', name: 'médio' }, { id: 'high', name: 'alto' }, { id: 'max', name: 'máximo' }]} onChange={(v) => void patch({ defaultEffort: v })} /></Row>
      <Row title="Conversas em paralelo" hint="Quantos agentes trabalham ao mesmo tempo. Os outros esperam a vez ('na fila').">
        <div className="slider"><input type="range" min={1} max={12} value={s.parallelThreads} onChange={(e) => void patch({ parallelThreads: Number(e.target.value) })} /><b>{s.parallelThreads}</b></div>
      </Row>
      <Row title="Tentar outra vez se falhar" hint="Repete uma vez, após 3 segundos, quando uma resposta falha por um erro passageiro."><Toggle on={s.autoRetry} label="Repetição automática" onChange={(v) => void patch({ autoRetry: v })} /></Row>
      <Row title="Arquivar conversas antigas" hint="As conversas continuam em disco; só saem das listas.">
        <Seg value={String(s.archiveAfterDays)} options={[{ id: '0', name: 'nunca' }, { id: '30', name: '30 dias' }, { id: '90', name: '90 dias' }, { id: '180', name: '6 meses' }]} onChange={(v) => void patch({ archiveAfterDays: Number(v) })} />
      </Row>
      {isDesktop && <Row title="Abrir o Clipy ao iniciar sessão"><Toggle on={s.launchAtLogin} label="Abrir ao iniciar" onChange={(v) => { void patch({ launchAtLogin: v }); void desktop?.setLaunchAtLogin?.(v); }} /></Row>}
    </>
  );
}

function Visual() {
  const s = useStore((s) => s.settings);
  return (
    <>
      <div className="themes">
        {THEMES.map((t) => (
          <button key={t.id} className={`theme-card ${s.theme === t.id ? 'on' : ''}`} onClick={() => void patch({ theme: t.id })}>
            <span className="theme-prev" style={{ background: `linear-gradient(160deg, ${t.colors[0]} 45%, ${t.colors[1]}), ${t.colors[0]}` }}>
              <i style={{ background: t.colors[2], boxShadow: `0 0 18px ${t.colors[2]}` }} />
              <Face shape="clip" color="#e6e8eb" size={52} paused />
            </span>
            <b>{t.name}</b><span>{t.sub}</span>
          </button>
        ))}
      </div>
      <Row title="Tipo de letra"><Seg value={s.font} options={[{ id: 'geist', name: 'Geist' }, { id: 'system', name: 'Do sistema' }, { id: 'mono', name: 'Monoespaçada' }]} onChange={(v) => void patch({ font: v })} /></Row>
      <Row title="Tamanho do texto"><div className="slider"><input type="range" min={12} max={18} value={s.fontSize} onChange={(e) => void patch({ fontSize: Number(e.target.value) })} /><b>{s.fontSize}px</b></div></Row>
      <Row title="Reduzir movimento" hint="Pára o céu, as partículas e as animações."><Toggle on={s.reduceMotion} label="Reduzir movimento" onChange={(v) => void patch({ reduceMotion: v })} /></Row>
    </>
  );
}

function ChatAvisos() {
  const s = useStore((s) => s.settings);
  return (
    <>
      <Row title="Passos de trabalho" hint="As ferramentas que o agente usa entre as respostas.">
        <Seg value={s.toolSteps} options={[{ id: 'collapsed', name: 'Recolhidos' }, { id: 'expanded', name: 'Abertos' }, { id: 'hidden', name: 'Escondidos' }]} onChange={(v) => void patch({ toolSteps: v })} />
      </Row>
      <Row title="Enviar mensagens com"><Seg value={s.sendKey} options={[{ id: 'enter', name: 'Enter' }, { id: 'mod-enter', name: isMac ? '⌘ Enter' : 'Ctrl Enter' }]} onChange={(v) => void patch({ sendKey: v })} /></Row>
      <Row title="Notificações do sistema" hint="Quando um agente precisa de ti, termina ou falha e a janela não está à frente."><Toggle on={s.notifications} label="Notificações" onChange={(v) => void patch({ notifications: v })} /></Row>
      <Row title="Sons" hint="Um som suave quando um agente precisa de ti."><Toggle on={s.sounds} label="Sons" onChange={(v) => void patch({ sounds: v })} /></Row>
    </>
  );
}

export function Engines() {
  const engines = useStore((s) => s.engines);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <h3 className="set-sub">Engines</h3>
      <p className="set-lead">O Clipy usa as CLIs de agentes que já tens, com as tuas contas. Não guarda palavras-passe.</p>
      {engines.map((e) => (
        <div key={e.id} className="set-card">
          <span className="engine-ic"><Icon name={e.id === 'claude' ? 'sparkle' : 'terminal'} size={18} /></span>
          <div><b>{e.name}</b><span>{e.installed ? `instalado · v${e.version} · ${Math.max(0, e.models.length - 1)} modelos` : 'não encontrado neste computador'}</span><em>{e.signInHint}</em></div>
          <span className={`pill ${e.installed && e.signedIn !== false ? 'allowed' : 'denied'}`}>{!e.installed ? 'em falta' : e.signedIn === false ? 'sem sessão' : 'pronto'}</span>
        </div>
      ))}
      <button className="btn" disabled={busy} onClick={async () => { setBusy(true); try { await api('POST', '/api/engines/refresh'); } finally { setBusy(false); } }}>{busy ? 'A procurar…' : 'Procurar outra vez'}</button>
      <p className="hint">Para instalar: <code>npm i -g @anthropic-ai/claude-code</code> ou <code>npm i -g opencode-ai</code>.</p>
    </>
  );
}

const KEYS: { name: string; label: string; hint: string }[] = [
  { name: 'ANTHROPIC_API_KEY', label: 'Anthropic', hint: 'Claude Code com chave de API em vez de subscrição' },
  { name: 'OPENAI_API_KEY', label: 'OpenAI', hint: 'modelos da OpenAI no OpenCode' },
  { name: 'OPENROUTER_API_KEY', label: 'OpenRouter', hint: 'muitos modelos com uma só chave' },
  { name: 'GEMINI_API_KEY', label: 'Google Gemini', hint: 'modelos Gemini no OpenCode' },
  { name: 'GROQ_API_KEY', label: 'Groq', hint: 'inferência rápida' },
];
export function Chaves() {
  const keys = useStore((s) => s.settings.keys);
  const [draft, setDraft] = useState<Record<string, string>>({});
  return (
    <>
      <h3 className="set-sub">Chaves e ligações</h3>
      <p className="set-lead">Chaves de API para as engines. Ficam num ficheiro só teu em <code>~/.clipy/keys.json</code>; a app nunca as volta a mostrar.</p>
      {KEYS.map((k) => (
        <Row key={k.name} title={k.label} hint={k.hint}>
          {keys[k.name]
            ? <><span className="pill allowed">definida</span><button className="btn sm" onClick={() => void api('PUT', '/api/settings/keys', { name: k.name, value: '' })}>Apagar</button></>
            : <><input className="set-input" type="password" autoComplete="off" placeholder="colar chave" value={draft[k.name] || ''} onChange={(e) => setDraft({ ...draft, [k.name]: e.target.value })} />
              <button className="btn sm primary" disabled={!draft[k.name]} onClick={async () => { await api('PUT', '/api/settings/keys', { name: k.name, value: draft[k.name] }); setDraft({ ...draft, [k.name]: '' }); }}>Guardar</button></>}
        </Row>
      ))}
      <p className="hint">As chaves só valem para conversas novas. Servidores MCP são por agente: abre o agente → Apps.</p>
    </>
  );
}

interface PairInfo { display: string; expiresAt: number; apk?: boolean; links: { url: string; kind: string; svg: string; app?: string; apk?: string }[] }
type Via = 'app' | 'install' | 'web';
const KIND: Record<string, string> = { lan: 'Rede de casa', tailscale: 'Tailscale (fora de casa)' };
const seenAgo = (t: number | null) => {
  if (!t) return 'ainda não ligou';
  const s = (Date.now() - t) / 1000;
  return s < 90 ? 'ligado agora' : s < 3600 ? `visto há ${Math.round(s / 60)} min` : s < 86400 ? `visto há ${Math.round(s / 3600)} h` : `visto a ${new Date(t).toLocaleDateString()}`;
};

export function Telemovel() {
  const [acc, setAcc] = useState<PhoneAccess | null>(null);
  const [pair, setPair] = useState<PairInfo | null>(null);
  const [pick, setPick] = useState(0);
  const [via, setVia] = useState<Via>('app');
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const known = useRef(0);
  const load = () => api<PhoneAccess>('GET', '/api/phone-access').then(setAcc).catch(() => undefined);
  useEffect(() => { void load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, []);
  // quando um telemóvel novo aparece, o código já serviu
  useEffect(() => {
    if (acc && known.current && acc.devices.length > known.current) setPair(null);
    if (acc) known.current = acc.devices.length;
  }, [acc]);
  useEffect(() => {
    if (!pair) return;
    const tick = () => { const l = Math.max(0, Math.round((pair.expiresAt - Date.now()) / 1000)); setLeft(l); if (!l) setPair(null); };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [pair]);
  const toggle = async (enabled: boolean) => {
    setErr(null); setBusy(true);
    try { setAcc(await api<PhoneAccess>('POST', '/api/phone-access', { enabled })); if (!enabled) setPair(null); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const start = async () => {
    setErr(null); setBusy(true);
    try { setPair(await api<PairInfo>('POST', '/api/phone-access/pair')); setPick(0); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const link = pair?.links[pick];
  return (
    <>
      <p className="set-lead">Fala com os teus agentes e aprova pedidos a partir do telemóvel. No Android há uma app; noutros telemóveis abre no navegador e fica no ecrã principal.</p>
      <Row title="Acesso do telemóvel" hint="Abre uma porta só para os teus telemóveis, protegida por uma chave de cada aparelho. Funciona na tua rede ou pelo Tailscale (cifrado, para fora de casa); nada passa por servidores do Clipy. Não uses em Wi‑Fi público.">
        <Toggle on={!!acc?.enabled} label="Acesso do telemóvel" onChange={(v) => void toggle(v)} />
      </Row>
      {err && <p className="hint warn">{err}</p>}
      {acc?.enabled && (
        <>
          {!acc.urls.length && <p className="hint warn">Não encontrei nenhuma rede. Liga o computador ao Wi‑Fi e volta aqui.</p>}
          <Row title="Emparelhar um telemóvel" hint="Gera um código que vale 5 minutos e serve uma vez.">
            <button className="btn primary" disabled={busy || !acc.urls.length} onClick={() => void start()}>{pair ? 'Novo código' : 'Emparelhar'}</button>
          </Row>
          {pair && link && (
            <>
              <div className="seg small">
                {pair.apk && link.app && <button className={via === 'app' ? 'on' : ''} onClick={() => setVia('app')}>App Android</button>}
                {pair.apk && link.apk && <button className={via === 'install' ? 'on' : ''} onClick={() => setVia('install')}>Instalar no Android</button>}
                <button className={via === 'web' || !pair.apk ? 'on' : ''} onClick={() => setVia('web')}>Navegador</button>
              </div>
              <div className="pair-box">
                <div className="pair-qr" dangerouslySetInnerHTML={{ __html: (pair.apk && via === 'app' && link.app) || (pair.apk && via === 'install' && link.apk) || link.svg }} />
                <div className="pair-info">
                  {via === 'install' && pair.apk ? (
                    <>
                      <span className="sp-k">Instalar a app</span>
                      <p className="hint">Lê o QR com a câmara e descarrega <code>clipy.apk</code>. O Android pede para autorizar instalações desta origem uma vez. Depois volta a <b>App Android</b> para ligar.</p>
                    </>
                  ) : (
                    <>
                      <span className="sp-k">Código</span>
                      <b className="pair-code">{pair.display}</b>
                      <span className="hint">Expira em {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
                      <p className="hint">{via === 'app' && pair.apk
                        ? <>Com a app Clipy instalada, lê o QR com a câmara: abre já ligada. Ou escreve na app <code>{link.url.replace('http://', '')}</code> e o código.</>
                        : <>Aponta a câmara ao QR, ou abre <code>{link.url}</code> no navegador e escreve o código.</>}</p>
                    </>
                  )}
                  {pair.links.length > 1 && <div className="seg small">{pair.links.map((l, i) => <button key={l.url} className={i === pick ? 'on' : ''} onClick={() => setPick(i)}>{KIND[l.kind] || l.kind}</button>)}</div>}
                </div>
              </div>
            </>
          )}
          <div className="sp-k">Telemóveis emparelhados</div>
          {!acc.devices.length && <p className="hint">Ainda nenhum.</p>}
          {acc.devices.map((d) => (
            <div key={d.id} className="set-card">
              <span className="engine-ic"><Icon name="phone" size={18} /></span>
              <div><b>{d.name}</b><span>{seenAgo(d.lastSeen)} · emparelhado a {new Date(d.createdAt).toLocaleDateString()}</span></div>
              <button className="btn sm" onClick={async () => { try { setAcc(await api<PhoneAccess>('DELETE', `/api/phone-access/devices/${d.id}`)); } catch (e) { setErr((e as Error).message); } }}>Remover</button>
            </div>
          ))}
        </>
      )}
    </>
  );
}

export function Uso() {
  const agents = useStore((s) => s.agents);
  const [u, setU] = useState<Record<string, { turns: number; tokens: number; costUsd: number }> | null>(null);
  useEffect(() => { void api<typeof u>('GET', '/api/usage').then(setU); }, []);
  const rows = agents.map((a) => ({ a, ...(u?.[a.id] || { turns: 0, tokens: 0, costUsd: 0 }) })).sort((x, y) => y.tokens - x.tokens || y.turns - x.turns);
  const tot = rows.reduce((t, r) => ({ turns: t.turns + r.turns, tokens: t.tokens + r.tokens, cost: t.cost + r.costUsd }), { turns: 0, tokens: 0, cost: 0 });
  const max = Math.max(1, ...rows.map((r) => r.tokens || r.turns * 1000));
  return (
    <>
      <h3 className="set-sub">Uso</h3>
      <p className="set-lead">Últimos 7 dias, como as engines reportam.</p>
      <div className="stats">
        <div><b>{tot.turns}</b><span>respostas</span></div>
        <div><b>{Math.round(tot.tokens / 1000)}k</b><span>tokens</span></div>
        <div><b>{tot.cost ? `$${tot.cost.toFixed(2)}` : '—'}</b><span>custo reportado</span></div>
      </div>
      {rows.map(({ a, turns, tokens }) => (
        <div key={a.id} className="use-row">
          <Face shape={a.shape} color={a.color} size={30} paused />
          <b style={{ color: a.color }}>{a.name}</b>
          <div className="bar"><i style={{ width: `${((tokens || turns * 1000) / max) * 100}%`, background: a.color }} /></div>
          <span>{turns} resp. · {Math.round(tokens / 1000)}k</span>
        </div>
      ))}
      <p className="hint">Em subscrições o custo não é reportado; contam-se tokens.</p>
    </>
  );
}

export function Atividade() {
  const [list, setList] = useState<{ id: string; ts: number; kind: string; text: string }[] | null>(null);
  useEffect(() => { void api<typeof list>('GET', '/api/activity').then(setList); }, []);
  return (
    <>
      <h3 className="set-sub">Atividade</h3>
      <p className="set-lead">O que mudou e o que aprovaste.</p>
      {list && !list.length && <p className="hint">Ainda sem registos.</p>}
      {list?.map((e) => (
        <div key={e.id} className="tl-row"><span className="tl-ic"><Icon name={e.kind === 'approval' ? 'check' : e.kind === 'agent' ? 'users' : e.kind === 'channel' ? 'chat' : 'sliders'} size={13} /></span><span className="tl-text">{e.text}</span><em>{new Date(e.ts).toLocaleString()}</em></div>
      ))}
    </>
  );
}

export function Copias() {
  const [msg, setMsg] = useState<string | null>(null);
  const [dir, setDir] = useState('');
  useEffect(() => { void api<{ home: string }>('GET', '/api/data-dir').then((d) => setDir(d.home)); }, []);
  return (
    <>
      <h3 className="set-sub">Cópias de segurança</h3>
      <p className="set-lead">Tudo o que o Clipy guarda fica no teu computador, em <code>{dir}</code>.</p>
      <Row title="Exportar tudo" hint="Agentes, equipas, conversas, rotinas e definições num ficheiro JSON na pasta Transferências. Não inclui chaves de API.">
        <button className="btn" onClick={async () => { const r = await api<{ file: string }>('POST', '/api/backup'); setMsg(r.file); }}>Exportar</button>
      </Row>
      {msg && <p className="hint ok">Guardado em {msg}</p>}
      {isDesktop && dir && <Row title="Pasta de dados"><button className="btn" onClick={() => openPath(dir)}>Abrir pasta</button></Row>}
    </>
  );
}

export function Sobre() {
  const host = useStore((s) => s.host);
  return (
    <>
      <h3 className="set-sub">Ajuda e sobre</h3>
      <Row title="Tour do Clipy" hint="O Clipy mostra-te a app outra vez."><button className="btn" onClick={startTour}>Ver o tour</button></Row>
      <div className="set-card">
        <Face shape="clip" color="#e6e8eb" size={64} />
        <div><b>Clipy v{host.version}</b><span>Agents that stick with you.</span><em>Os dados ficam no teu computador. Nada sai dele além do que as próprias engines enviam aos seus fornecedores.</em></div>
      </div>
      <div className="sp-k">Atalhos</div>
      {[[`${isMac ? '⌘' : 'Ctrl'} K`, 'procurar qualquer coisa'], [`${isMac ? '⌘' : 'Ctrl'} N`, 'novo agente'], ['Esc', 'voltar'], ['← ↑ → ↓', 'mover o mapa'], ['+ / −', 'aproximar / afastar'], ['0', 'enquadrar tudo'], [`${isMac ? '⌘' : 'Ctrl'} ⇧ Espaço`, 'trazer o Clipy para a frente']].map(([k, d]) => (
        <div key={k} className="set-row"><kbd>{k}</kbd><span>{d}</span></div>
      ))}
    </>
  );
}
