// As definições (como o "You" do Orbit): à volta do Clipy, cada uma abre na coluna
// com o mesmo kit dos painéis dos agentes. Nada abre por cima do mapa.
import { useEffect, useRef, useState } from 'react';
import type { PhoneAccess, Routine, Settings, ThemeId } from '../../../shared/types.ts';
import { desktop, isDesktop, isMac, openExternal, openPath } from '../bridge.ts';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Empty, Field, Item, Panel, Pills, Row, Rows, Sec, Switch, Tiles, Toggle } from '../ui/kit.tsx';
import { DAYS, nextRunAt } from '../agent/SystemPanels.tsx';
import { api, closeFocus, openAgent, useStore } from '../store.ts';
import { startTour } from './Tour.tsx';

const patch = (p: Partial<Settings>) => api('PATCH', '/api/settings', p);
const back = { label: 'Mapa da equipa', onClick: closeFocus };
const P = (props: Omit<Parameters<typeof Panel>[0], 'back' | 'onClose'>) => <Panel {...props} back={back} onClose={closeFocus} />;

/** A página certa para o sistema escolhido à volta do Clipy. */
export function SettingsColumn({ tab }: { tab: string }) {
  const page = ({ rotinas: Rotinas, conta: Agentes, engines: Engines, chaves: Chaves, telemovel: Telemovel, aparencia: Aparencia, chat: ChatAvisos, agentes: Agentes, uso: Uso, dados: Dados, sobre: Sobre } as Record<string, () => React.ReactElement>)[tab] || Telemovel;
  const Page = page;
  return <div className="col-sys" key={tab}><Page /></div>;
}

// ── Sobre ti ──
/** O teu nome e o que os agentes sabem de ti (vive no fundo da página Agentes). */
function SobreTi() {
  const profile = useStore((s) => s.profile);
  const s = useStore((s) => s.settings);
  const [name, setName] = useState(profile.name);
  const [about, setAbout] = useState(s.aboutMe);
  useEffect(() => setName(profile.name), [profile.name]);
  return (
    <Sec label="O que sabem de ti">
      <Field label="O teu nome"><input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== profile.name && void api('PATCH', '/api/profile', { name })} /></Field>
      <Field label="Sobre ti" hint="Vai no contexto de todos os agentes: profissão, língua, como gostas que te respondam.">
        <textarea rows={4} value={about} placeholder="Ex.: Gosto de respostas curtas e diretas, em português de Portugal." onChange={(e) => setAbout(e.target.value)} onBlur={() => about !== s.aboutMe && void patch({ aboutMe: about })} />
      </Field>
    </Sec>
  );
}

// ── Rotinas: o trabalho agendado de todos os agentes ──
const schedText = (r: Routine) => (r.schedule.kind === 'once' ? `uma vez · ${new Date(r.schedule.at).toLocaleString('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
  : r.schedule.kind === 'daily' ? `${r.schedule.days && r.schedule.days.length < 7 ? r.schedule.days.map((d) => DAYS[d]).join(' ') : 'todos os dias'} às ${r.schedule.time}` : `a cada ${r.schedule.minutes} min`);
function Rotinas() {
  const routines = useStore((s) => s.routines);
  const agents = useStore((s) => s.agents);
  const on = routines.filter((r) => r.enabled);
  const soon = on.map((r) => ({ r, at: nextRunAt(r) })).filter((x) => x.at).sort((a, b) => a.at! - b.at!)[0];
  const owners = agents.filter((a) => routines.some((r) => r.agentId === a.id));
  return (
    <P icon="clock" kicker="Rotinas" title={routines.length ? `${on.length} de ${routines.length} ligadas` : 'Nenhuma rotina'}
      desc={soon ? `A próxima: ${soon.r.title}, ${new Date(soon.at!).toLocaleString('pt-PT', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}.` : 'Trabalho que os agentes fazem sozinhos, a horas certas. Continua com a janela fechada.'}>
      {!routines.length && <Empty icon="clock">Pede a um agente “todas as manhãs, resume os emails”, ou abre um agente → Rotinas.</Empty>}
      {owners.map((a) => (
        <Sec key={a.id} label={a.name} aside={<button className="btn sm ghost" onClick={() => openAgent(a.id, 'routines')}>Nova</button>}>
          <Rows>{routines.filter((r) => r.agentId === a.id).map((r) => {
            const next = r.enabled ? nextRunAt(r) : null;
            return (
              <Row key={r.id} label={<span className="rt-name"><Face shape={a.shape} color={a.color} size={22} state="idle" paused />{r.title}</span>} hint={`${schedText(r)}${next ? ` · próxima ${new Date(next).toLocaleString('pt-PT', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}${r.lastRunAt ? ` · correu ${new Date(r.lastRunAt).toLocaleString('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}`}>
                <button className="btn sm ghost" onClick={() => void api('POST', `/api/routines/${r.id}/run`)}>Correr</button>
                <Switch on={r.enabled} onChange={(v) => void api('PATCH', `/api/routines/${r.id}`, { enabled: v })} label="Ligada" />
              </Row>
            );
          })}</Rows>
        </Sec>
      ))}
      {!!routines.length && <p className="kp-note">Para mudar ou apagar uma rotina, abre o agente → Rotinas.</p>}
    </P>
  );
}

// ── Engines ──
const ENGINE_META: Record<string, { by: string; mark: string; tint: string; install: string; site: string }> = {
  claude: { by: 'Anthropic', mark: '✳', tint: '#d97757', install: 'npm i -g @anthropic-ai/claude-code', site: 'https://docs.anthropic.com/claude-code' },
  opencode: { by: 'SST · código aberto', mark: '▌', tint: '#e8e6e3', install: 'npm i -g opencode-ai', site: 'https://opencode.ai' },
};
function Engines() {
  const engines = useStore((s) => s.engines);
  const agents = useStore((s) => s.agents);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const ready = engines.filter((e) => e.installed && e.signedIn !== false).length;
  const refresh = async () => { setBusy(true); try { await api('POST', '/api/engines/refresh'); } finally { setBusy(false); } };
  return (
    <P icon="cpu" kicker="Engines" title={`${ready} de ${engines.length} prontas`} desc="As CLIs de agentes que já tens, com as tuas contas. O Clipy não guarda palavras-passe."
      actions={<button className="btn sm ghost" disabled={busy} onClick={() => void refresh()}><Icon name="retry" size={13} />{busy ? 'A procurar…' : 'Procurar outra vez'}</button>}>
      <div className="kp-cards">
        {engines.map((e) => {
          const m = ENGINE_META[e.id] || { by: '', mark: e.name[0], tint: '#999', install: '', site: '' };
          const st = !e.installed ? { t: 'Não instalada', c: 'bad' } : e.signedIn === false ? { t: 'Sem sessão', c: 'warn' } : { t: 'Pronta', c: 'good' };
          const users = agents.filter((a) => a.engine === e.id).length;
          const isOpen = open === e.id;
          return (
            <div key={e.id} className={`kp-card ${isOpen ? 'open' : ''}`}>
              <button className="kp-card-h" onClick={() => setOpen(isOpen ? null : e.id)} aria-expanded={isOpen}>
                <span className="kp-logo" style={{ color: m.tint }}>{m.mark}</span>
                <span className="kp-card-t"><b>{e.name}</b><em>{m.by}</em></span>
                <Icon name="chevDown" size={14} />
              </button>
              <div className="kp-card-f">
                <span className={`kp-status ${st.c}`}><i />{st.t}</span>
                <span className="kp-mono">{e.installed ? `v${e.version}` : '—'}</span>
              </div>
              {isOpen && (
                <div className="kp-card-more">
                  <Rows>
                    <Row label="Modelos">{Math.max(0, e.models.length - 1)}</Row>
                    <Row label="Agentes a usar">{users}</Row>
                  </Rows>
                  {e.signInHint && <p className={e.signedIn === false ? 'kp-note warn' : 'kp-note'}>{e.signInHint}</p>}
                  {!e.installed && m.install && <Field label="Para instalar, num terminal"><input className="mono" readOnly value={m.install} onFocus={(ev) => ev.currentTarget.select()} /></Field>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="kp-note">Os agentes novos usam a engine e o esforço que escolheres em <b>Agentes</b>; cada agente pode mudar na sua Engine.</p>
    </P>
  );
}

// ── Chaves ──
const KEYS: { name: string; label: string; hint: string; group: 'engines' | 'voz' }[] = [
  { name: 'ANTHROPIC_API_KEY', label: 'Anthropic', hint: 'Claude Code com chave em vez de subscrição', group: 'engines' },
  { name: 'OPENAI_API_KEY', label: 'OpenAI', hint: 'modelos OpenAI no OpenCode e a voz (ditado e chamadas)', group: 'engines' },
  { name: 'OPENROUTER_API_KEY', label: 'OpenRouter', hint: 'muitos modelos com uma só chave', group: 'engines' },
  { name: 'GEMINI_API_KEY', label: 'Google Gemini', hint: 'modelos Gemini no OpenCode', group: 'engines' },
  { name: 'GROQ_API_KEY', label: 'Groq', hint: 'inferência rápida e voz grátis (ditado e chamadas)', group: 'engines' },
];
function KeyRow({ k }: { k: typeof KEYS[number] }) {
  const set = useStore((s) => !!s.settings.keys[k.name]);
  const [draft, setDraft] = useState('');
  const [edit, setEdit] = useState(false);
  const save = async () => { await api('PUT', '/api/settings/keys', { name: k.name, value: draft }); setDraft(''); setEdit(false); };
  return (
    <div className="kp-key">
      <Row label={k.label} hint={k.hint}>
        {set && !edit ? <><span className="kp-status good"><i />Guardada</span><button className="btn sm ghost" onClick={() => void api('PUT', '/api/settings/keys', { name: k.name, value: '' })}>Apagar</button></>
          : !edit ? <button className="btn sm" onClick={() => setEdit(true)}><Icon name="plus" size={13} />Adicionar</button> : null}
      </Row>
      {edit && (
        <div className="kp-key-edit">
          <input className="kp-input mono" type="password" autoFocus autoComplete="off" placeholder={`Cola a chave ${k.label}`} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && draft) void save(); if (e.key === 'Escape') setEdit(false); }} />
          <button className="btn sm ghost" onClick={() => setEdit(false)}>Cancelar</button>
          <button className="btn sm primary" disabled={!draft} onClick={() => void save()}>Guardar</button>
        </div>
      )}
    </div>
  );
}
function Chaves() {
  const n = useStore((s) => Object.values(s.settings.keys).filter(Boolean).length);
  return (
    <P icon="key" kicker="Chaves" title={n ? `${n} ${n === 1 ? 'chave guardada' : 'chaves guardadas'}` : 'Nenhuma chave'} desc="Só precisas delas para usar APIs em vez das tuas subscrições. Ficam em ~/.clipy/keys.json e a app nunca as volta a mostrar.">
      <Sec label="Fornecedores">
        <div className="kp-keys">{KEYS.map((k) => <KeyRow key={k.name} k={k} />)}</div>
      </Sec>
      <p className="kp-note">Valem para as conversas novas. As apps (MCP) são de cada agente: abre o agente → Apps.</p>
    </P>
  );
}

// ── Telemóvel ──
interface PairInfo { display: string; expiresAt: number; apk?: boolean; links: { url: string; kind: string; svg: string; app?: string; apk?: string }[] }
type Via = 'app' | 'web';
const KIND: Record<string, string> = { lan: 'Rede de casa', tailscale: 'Tailscale' };
const seenAgo = (t: number | null) => {
  if (!t) return 'ainda não ligou';
  const s = (Date.now() - t) / 1000;
  return s < 90 ? 'ligado agora' : s < 3600 ? `visto há ${Math.round(s / 60)} min` : s < 86400 ? `visto há ${Math.round(s / 3600)} h` : `visto a ${new Date(t).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })}`;
};
function Telemovel() {
  const [acc, setAcc] = useState<PhoneAccess | null>(null);
  const [pair, setPair] = useState<PairInfo | null>(null);
  const [pick, setPick] = useState(0);
  const [via, setVia] = useState<Via>('app');
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const known = useRef(0);
  const screenOn = useStore((x) => x.settings.phoneScreen);
  const [inst, setInst] = useState<{ url: string; svg: string } | null>(null);
  useEffect(() => { api<{ url: string; svg: string }>('GET', '/api/phone/install-qr').then(setInst).catch(() => undefined); }, []);
  const load = () => api<PhoneAccess>('GET', '/api/phone-access').then(setAcc).catch(() => undefined);
  useEffect(() => { void load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, []);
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
    try { const p = await api<PairInfo>('POST', '/api/phone-access/pair'); setPair(p); setPick(0); setVia('app'); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const link = pair?.links[pick];
  const n = acc?.devices.length || 0;
  const qr = pair && link ? ((via === 'app' && link.app) || link.svg) : '';
  return (
    <P icon="phone" kicker="Telemóvel" title={n ? `${n} ${n === 1 ? 'telemóvel' : 'telemóveis'}` : 'Nenhum ainda'}
      desc="Fala com os agentes e aprova pedidos fora do computador. Na tua rede ou pelo Tailscale; nada passa por servidores do Clipy.">
      <Sec label="1 · Instalar a app Android">
        <div className="kp-pair">
          <button className="kp-qr" title="Abrir a página da app Android" onClick={() => inst && openExternal(inst.url)} dangerouslySetInnerHTML={{ __html: inst?.svg || '' }} />
          <div className="kp-pair-t">
            <span className="kp-kick">Com a câmara do telemóvel</span>
            <b className="kp-step-t">Abre a página da app e instala</b>
            <p>Leva-te a <b className="kp-mono">{inst ? inst.url.replace('https://', '') : '…'}</b>, com a APK e os passos. O Android pede uma vez para autorizar o navegador a instalar apps.</p>
            <span className="kp-links">
              <button className="btn sm" onClick={() => inst && openExternal(inst.url)}>Abrir a página</button>
              {pair?.apk && link && <button className="btn sm ghost" onClick={() => openExternal(`${link.url}/clipy.apk`)}>Descarregar deste computador</button>}
            </span>
          </div>
        </div>
        <p className="kp-note">No iPhone não precisas de instalar nada: no passo 3 escolhe <b>Navegador / iPhone</b>.</p>
      </Sec>
      <Rows>
        <Toggle label="2 · Acesso do telemóvel" hint="Liga uma porta só para os teus telemóveis, com uma chave por aparelho. Não uses em Wi-Fi público." on={!!acc?.enabled} onChange={(v) => !busy && void toggle(v)} />
        {acc?.enabled && <Toggle label="Ver o ecrã no telemóvel" hint="Os telemóveis emparelhados podem ver este ecrã ao vivo (em Mostrado), para acompanhares o que os agentes fazem. Só imagem: não controlam nada." on={screenOn} onChange={(v) => void patch({ phoneScreen: v })} />}
      </Rows>
      {err && <p className="kp-note warn">{err}</p>}
      {acc?.enabled && (
        <>
          {!acc.urls.length && <p className="kp-note warn">Não encontrei nenhuma rede. Liga o computador ao Wi-Fi e volta aqui.</p>}
          <Sec label="3 · Ligar com o QR" aside={<button className="btn sm primary" disabled={busy || !acc.urls.length} onClick={() => void start()}>{pair ? 'Novo código' : 'Emparelhar'}</button>}>
            {!pair && <p>Gera um código que vale 5 minutos e serve uma vez.</p>}
            {pair && link && (
              <>
                <Pills value={via} onChange={setVia} options={[{ id: 'app' as Via, label: 'App Android' }, { id: 'web' as Via, label: 'Navegador / iPhone' }]} />
                <div className="kp-pair">
                  <div className="kp-qr" dangerouslySetInnerHTML={{ __html: qr }} />
                  <div className="kp-pair-t">
                    {(
                      <>
                        <span className="kp-kick">Código</span>
                        <b className="kp-code">{pair.display}</b>
                        <span className="kp-mono" style={{ color: 'var(--c-text-3)' }}>expira em {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
                        <p>{via === 'app' ? <>Na app, carrega em <b>Ler o QR</b>: fica ligada a este computador, com os mesmos agentes. Ou escreve na app <b className="kp-mono">{link.url.replace('http://', '')}</b> e o código.</> : <>Lê o QR, ou abre <b className="kp-mono">{link.url}</b> no navegador e escreve o código.</>}</p>
                      </>
                    )}
                  </div>
                </div>
                {pair.links.length > 1 && <Pills value={String(pick)} onChange={(v) => setPick(Number(v))} options={pair.links.map((l, i) => ({ id: String(i), label: KIND[l.kind] || l.kind }))} />}
              </>
            )}
          </Sec>
          <Sec label="Emparelhados">
            {!n && <p>Ainda nenhum.</p>}
            <div className="kp-list">{acc.devices.map((d) => (
              <Item key={d.id} icon={<Icon name="phone" size={14} />} title={d.name} meta={`${seenAgo(d.lastSeen)} · desde ${new Date(d.createdAt).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })}`}
                right={<span role="button" tabIndex={0} className="btn sm ghost" onClick={async () => { try { setAcc(await api<PhoneAccess>('DELETE', `/api/phone-access/devices/${d.id}`)); } catch (e) { setErr((e as Error).message); } }}>Remover</span>} />
            ))}</div>
          </Sec>
        </>
      )}
    </P>
  );
}

// ── Aparência ──
const THEMES: { id: ThemeId; name: string; sub: string; colors: [string, string, string] }[] = [
  { id: 'brasa', name: 'Brasa', sub: 'O original, quente e escuro', colors: ['#0f0e0c', '#2a2823', '#ffb04d'] },
  { id: 'noite', name: 'Noite estrelada', sub: 'Azul profundo com estrelas', colors: ['#070b1a', '#1e2b5e', '#ffc46b'] },
  { id: 'por-do-sol', name: 'Pôr do sol', sub: 'Laranja, rosa e roxo', colors: ['#170c17', '#ff7a3d', '#ff4f7a'] },
  { id: 'aurora', name: 'Aurora', sub: 'Verdes e turquesas', colors: ['#05100f', '#29f2a6', '#6a5cff'] },
  { id: 'oceano', name: 'Oceano', sub: 'Azuis-petróleo e bolhas', colors: ['#04121c', '#16415c', '#5fd0f0'] },
];
function Aparencia() {
  const s = useStore((s) => s.settings);
  const cur = THEMES.find((t) => t.id === s.theme) || THEMES[0];
  return (
    <P icon="sparkle" kicker="Aparência" title={cur.name} desc="O céu por trás dos teus agentes muda a app toda.">
      <div className="kp-themes">
        {THEMES.map((t) => (
          <button key={t.id} className={`kp-theme ${s.theme === t.id ? 'on' : ''}`} onClick={() => void patch({ theme: t.id })} aria-pressed={s.theme === t.id}>
            <span className="kp-theme-prev" style={{ background: `radial-gradient(120% 90% at 50% 120%, ${t.colors[2]}55, transparent 60%), linear-gradient(160deg, ${t.colors[0]} 45%, ${t.colors[1]})` }}>
              <Face shape="clip" color="#e6e8eb" size={40} paused />
            </span>
            <span className="kp-theme-t"><b>{t.name}</b><em>{s.theme === t.id ? 'em uso' : t.sub}</em></span>
          </button>
        ))}
      </div>
      <Rows>
        <Row label="Tipo de letra"><Pills value={s.font} options={[{ id: 'geist', label: 'Geist' }, { id: 'system', label: 'Sistema' }, { id: 'mono', label: 'Mono' }]} onChange={(v) => void patch({ font: v })} /></Row>
        <Row label="Tamanho do texto"><div className="kp-range"><input type="range" min={12} max={18} value={s.fontSize} onChange={(e) => void patch({ fontSize: Number(e.target.value) })} /><b className="kp-mono">{s.fontSize}px</b></div></Row>
        <Toggle label="Reduzir movimento" hint="Pára o céu, as partículas e as animações." on={s.reduceMotion} onChange={(v) => void patch({ reduceMotion: v })} />
      </Rows>
    </P>
  );
}

// ── Chat e avisos ──
function ChatAvisos() {
  const s = useStore((s) => s.settings);
  return (
    <P icon="chat" kicker="Chat e avisos" title={s.notifications ? 'Avisos ligados' : 'Sem avisos'}>
      <Sec label="Passos de trabalho">
        <Tiles value={s.toolSteps} onChange={(v) => void patch({ toolSteps: v })} options={[{ id: 'collapsed', label: 'Recolhidos', icon: 'chevDown' }, { id: 'expanded', label: 'Abertos', icon: 'clipboard' }, { id: 'hidden', label: 'Escondidos', icon: 'eye' }]} />
        <p>As ferramentas que o agente usa entre as respostas.</p>
      </Sec>
      <Rows>
        <Row label="Enviar com"><Pills value={s.sendKey} options={[{ id: 'enter', label: 'Enter' }, { id: 'mod-enter', label: isMac ? '⌘ Enter' : 'Ctrl Enter' }]} onChange={(v) => void patch({ sendKey: v })} /></Row>
        <Toggle label="Notificações do sistema" hint="Quando um agente precisa de ti, acaba ou falha e a janela está escondida." on={s.notifications} onChange={(v) => void patch({ notifications: v })} />
        <Toggle label="Sons" hint="Um som suave quando um agente precisa de ti." on={s.sounds} onChange={(v) => void patch({ sounds: v })} />
      </Rows>
    </P>
  );
}

// ── Agentes (comportamento por omissão) ──
function Agentes() {
  const s = useStore((s) => s.settings);
  const engines = useStore((s) => s.engines);
  return (
    <P icon="sliders" kicker="Agentes" title={`${s.parallelThreads} a trabalhar ao mesmo tempo`} desc="Como trabalham os teus agentes e com o que começam os novos.">
      <Sec label="Agentes novos">
        <Tiles value={s.defaultEngine} onChange={(v) => void patch({ defaultEngine: v })} options={engines.map((e) => ({ id: e.id, label: e.name, icon: 'cpu' as IconName, sub: e.installed ? 'instalada' : 'não instalada' }))} />
        <Pills value={s.defaultEffort} options={[{ id: 'low', label: 'Esforço baixo' }, { id: 'medium', label: 'Médio' }, { id: 'high', label: 'Alto' }, { id: 'max', label: 'Máximo' }]} onChange={(v) => void patch({ defaultEffort: v })} />
      </Sec>
      <Rows>
        <Row label="Conversas em paralelo" hint="As outras esperam a vez."><div className="kp-range"><input type="range" min={1} max={12} value={s.parallelThreads} onChange={(e) => void patch({ parallelThreads: Number(e.target.value) })} /><b className="kp-mono">{s.parallelThreads}</b></div></Row>
        <Toggle label="Tentar outra vez se falhar" hint="Repete uma vez, 3 s depois, quando o erro é passageiro." on={s.autoRetry} onChange={(v) => void patch({ autoRetry: v })} />
        <Row label="Arquivar conversas paradas"><Pills value={String(s.archiveAfterDays)} options={[{ id: '0', label: 'Nunca' }, { id: '30', label: '30 d' }, { id: '90', label: '90 d' }, { id: '180', label: '180 d' }]} onChange={(v) => void patch({ archiveAfterDays: Number(v) })} /></Row>
        {isDesktop && <Toggle label="Abrir o Clipy ao iniciar sessão" on={s.launchAtLogin} onChange={(v) => { void patch({ launchAtLogin: v }); void desktop?.setLaunchAtLogin?.(v); }} />}
      </Rows>
      <SobreTi />
    </P>
  );
}

// ── Uso ──
function Uso() {
  const agents = useStore((s) => s.agents);
  const [u, setU] = useState<Record<string, { turns: number; tokens: number; costUsd: number }> | null>(null);
  useEffect(() => { void api<typeof u>('GET', '/api/usage').then(setU); }, []);
  const rows = agents.map((a) => ({ a, ...(u?.[a.id] || { turns: 0, tokens: 0, costUsd: 0 }) })).sort((x, y) => y.tokens - x.tokens || y.turns - x.turns);
  const tot = rows.reduce((t, r) => ({ turns: t.turns + r.turns, tokens: t.tokens + r.tokens, cost: t.cost + r.costUsd }), { turns: 0, tokens: 0, cost: 0 });
  const max = Math.max(1, ...rows.map((r) => r.tokens || r.turns * 1000));
  return (
    <P icon="gauge" kicker="Uso · 7 dias" title={tot.cost ? `$${tot.cost.toFixed(2)}` : `${Math.round(tot.tokens / 1000)}k tokens`} desc="Como as engines reportam. Em subscrições não há custo, só tokens.">
      <div className="kp-stats">
        <div><b>{tot.turns}</b><span>respostas</span></div>
        <div><b>{Math.round(tot.tokens / 1000)}k</b><span>tokens</span></div>
        <div><b>{tot.cost ? `$${tot.cost.toFixed(2)}` : '—'}</b><span>custo</span></div>
      </div>
      <Sec label="Por agente">
        <div className="kp-list">{rows.map(({ a, turns, tokens }) => (
          <div key={a.id} className="kp-use">
            <Face shape={a.shape} color={a.color} size={28} paused />
            <b>{a.name}</b>
            <span className="kp-bar"><i style={{ width: `${((tokens || turns * 1000) / max) * 100}%`, background: a.color }} /></span>
            <em className="kp-mono">{turns} · {Math.round(tokens / 1000)}k</em>
          </div>
        ))}</div>
      </Sec>
    </P>
  );
}

// ── Dados ──
function Dados() {
  const [msg, setMsg] = useState<string | null>(null);
  const [dir, setDir] = useState('');
  const [list, setList] = useState<{ id: string; ts: number; kind: string; text: string }[] | null>(null);
  useEffect(() => { void api<{ home: string }>('GET', '/api/data-dir').then((d) => setDir(d.home)); void api<typeof list>('GET', '/api/activity').then(setList); }, []);
  return (
    <P icon="folder" kicker="Dados" title="No teu computador" desc="Agentes, conversas, rotinas e definições ficam só aqui.">
      <Rows>
        <Row label="Pasta de dados" hint={<span className="kp-mono">{dir}</span>}>{isDesktop && dir && <button className="btn sm ghost" onClick={() => openPath(dir)}>Abrir</button>}</Row>
        <Row label="Exportar tudo" hint="Um JSON na pasta Transferências, sem chaves de API."><button className="btn sm" onClick={async () => { const r = await api<{ file: string }>('POST', '/api/backup'); setMsg(r.file); }}>Exportar</button></Row>
      </Rows>
      {msg && <p className="kp-note">Guardado em <span className="kp-mono">{msg}</span></p>}
      <Sec label="Registo">
        {list && !list.length && <Empty icon="clipboard">Ainda sem registos.</Empty>}
        <div className="kp-list">{list?.slice(0, 60).map((e) => (
          <Item key={e.id} icon={<Icon name={e.kind === 'approval' ? 'shield' : e.kind === 'agent' ? 'users' : e.kind === 'channel' ? 'chat' : 'sliders'} size={14} />} title={e.text}
            right={new Date(e.ts).toLocaleString('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} />
        ))}</div>
      </Sec>
    </P>
  );
}

// ── Sobre ──
function Sobre() {
  const host = useStore((s) => s.host);
  const mod = isMac ? '⌘' : 'Ctrl';
  return (
    <P icon="info" kicker="Sobre" title={`Clipy v${host.version}`}>
      <div className="kp-about">
        <img className="kp-about-mark" src="./logo-mark.svg" alt="Clipy" height={96} />
        <div><b>Agents that stick with you.</b><p>Nada sai do teu computador além do que as próprias engines enviam aos seus fornecedores.</p></div>
      </div>
      <Rows>
        <Row label="Tour do Clipy" hint="Mostra-te a app outra vez."><button className="btn sm" onClick={startTour}>Ver o tour</button></Row>
      </Rows>
      <Sec label="Atalhos">
        <div className="kp-keys-list">
          {[[`${mod} K`, 'Procurar qualquer coisa'], [`${mod} N`, 'Novo agente'], ['Esc', 'Voltar'], ['← ↑ → ↓', 'Mover o mapa'], ['+ −', 'Aproximar e afastar'], ['0', 'Enquadrar tudo'], [`${mod} ⇧ Espaço`, 'Trazer o Clipy para a frente']].map(([k, d]) => (
            <div key={k}><span>{d}</span><kbd>{k}</kbd></div>
          ))}
        </div>
      </Sec>
    </P>
  );
}
