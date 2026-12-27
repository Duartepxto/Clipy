// As definições (como o "You" do Orbit): à volta do Clipy, cada uma abre na coluna
// com o mesmo kit dos painéis dos agentes. Nada abre por cima do mapa.
import { useEffect, useRef, useState } from 'react';
import type { PhoneAccess, Routine, Settings, ThemeId, UsageReport } from '../../../shared/types.ts';
import { desktop, isDesktop, isLinkedWorkspace, isMac, openExternal, openPath } from '../bridge.ts';
import { Face } from '../ui/Face.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Embedded, Empty, Field, Item, Panel, Pills, Row, Rows, Sec, Switch, Tiles, Toggle } from '../ui/kit.tsx';
import { AppsList, DAYS, nextRunAt } from '../agent/SystemPanels.tsx';
import { api, closeFocus, openAgent, useStore } from '../store.ts';
import { RoutineIdeas } from '../home/Pages.tsx';
import { Updates } from './Updates.tsx';
import { InviteDesktop, WorkspaceLink } from './WorkspaceLink.tsx';
import { WorkspaceSync } from './WorkspaceSync.tsx';
import { startTour } from './Tour.tsx';

const patch = (p: Partial<Settings>) => api('PATCH', '/api/settings', p);
// as secções estão à volta do Clipy no mapa (ou em separadores, numa janela estreita)
const P = (props: Omit<Parameters<typeof Panel>[0], 'back' | 'onClose'>) => <Panel {...props} onClose={closeFocus} />;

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
  useEffect(() => setAbout(s.aboutMe), [s.aboutMe]);
  return (
    <Sec label="What they know about you">
      <Field label="Your name"><input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== profile.name && void api('PATCH', '/api/profile', { name })} /></Field>
      <Field label="About you" hint="Goes into every agent’s context: your job, language, how you like answers.">
        <textarea rows={4} value={about} placeholder="E.g. I like short, direct answers." onChange={(e) => setAbout(e.target.value)} onBlur={() => about !== s.aboutMe && void patch({ aboutMe: about })} />
      </Field>
    </Sec>
  );
}

// ── Rotinas: o trabalho agendado de todos os agentes ──
const schedText = (r: Routine) => (r.schedule.kind === 'once' ? `once · ${new Date(r.schedule.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
  : r.schedule.kind === 'hook' ? 'when its address is called' : r.schedule.kind === 'daily' ? `${r.schedule.days && r.schedule.days.length < 7 ? r.schedule.days.map((d) => DAYS[d]).join(' ') : 'every day'} at ${r.schedule.time}` : `every ${r.schedule.minutes} min`);
export function Rotinas() {
  const routines = useStore((s) => s.routines);
  const agents = useStore((s) => s.agents);
  const on = routines.filter((r) => r.enabled);
  const soon = on.map((r) => ({ r, at: nextRunAt(r) })).filter((x) => x.at).sort((a, b) => a.at! - b.at!)[0];
  const owners = agents.filter((a) => routines.some((r) => r.agentId === a.id));
  return (
    <P icon="clock" kicker="Routines" title={routines.length ? `${on.length} of ${routines.length} on` : 'No routines'}
      desc={soon ? `Next up: ${soon.r.title}, ${new Date(soon.at!).toLocaleString('en-GB', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}.` : 'Work your agents do on their own, on a schedule. It keeps going with the window closed.'}>
      <RoutineIdeas />
      {!routines.length && <Empty icon="clock">No routines yet. Pick an idea above, or ask an agent “every morning, summarise my email”.</Empty>}
      {owners.map((a) => (
        <Sec key={a.id} label={a.name} aside={<button className="btn sm ghost" onClick={() => openAgent(a.id, 'routines')}>New</button>}>
          <Rows>{routines.filter((r) => r.agentId === a.id).map((r) => {
            const next = r.enabled ? nextRunAt(r) : null;
            return (
              <Row key={r.id} label={<span className="rt-name"><Face shape={a.shape} color={a.color} size={22} state="idle" paused />{r.title}</span>} hint={`${schedText(r)}${next ? ` · next ${new Date(next).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}${r.lastRunAt ? ` · ${r.quiet && r.checkedAt === r.lastRunAt ? 'nothing new' : 'ran'} ${new Date(r.lastRunAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}${r.quiet && r.check && r.saved ? ` · ${r.saved} ${r.saved === 1 ? 'run' : 'runs'} saved` : ''}`}>
                <button className="btn sm ghost" onClick={() => void api('POST', `/api/routines/${r.id}/run`)}>Run</button>
                <button className={`btn sm ${r.light ? '' : 'ghost'}`} title={r.light ? 'Runs on a fast, cheap model at low effort' : 'Runs on the agent’s own model'} onClick={() => void api('PATCH', `/api/routines/${r.id}`, { light: !r.light })}>{r.light ? 'Light' : 'Full'}</button>
                <button className={`btn sm ${r.quiet ? '' : 'ghost'}`} title={r.quiet ? r.check ? 'Checks first, and only calls the agent when something changed' : 'Only tells you when there is something to tell' : 'Every run tells you'} onClick={() => void api('PATCH', `/api/routines/${r.id}`, { quiet: !r.quiet })}>{r.quiet ? 'Only news' : 'Always'}</button>
                <Switch on={r.enabled} onChange={(v) => void api('PATCH', `/api/routines/${r.id}`, { enabled: v })} label="On" />
              </Row>
            );
          })}</Rows>
        </Sec>
      ))}
      {!!routines.length && <p className="kp-note">To change or delete a routine, open the agent → Routines.</p>}
    </P>
  );
}

// ── Engines ──
const ENGINE_META: Record<string, { by: string; mark: string; tint: string; install: string; site: string }> = {
  claude: { by: 'Anthropic', mark: '✳', tint: '#d97757', install: 'npm i -g @anthropic-ai/claude-code', site: 'https://docs.anthropic.com/claude-code' },
  codex: { by: 'OpenAI · ChatGPT', mark: '>_', tint: '#a6e8cc', install: 'npm i -g @openai/codex@latest', site: 'https://developers.openai.com/codex' },
  opencode: { by: 'SST · open source', mark: '▌', tint: '#e8e6e3', install: 'npm i -g opencode-ai', site: 'https://opencode.ai' },
};
function Engines() {
  const engines = useStore((s) => s.engines);
  const agents = useStore((s) => s.agents);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const ready = engines.filter((e) => e.installed && e.signedIn !== false).length;
  const refresh = async () => { setBusy(true); try { await api('POST', '/api/engines/refresh'); } finally { setBusy(false); } };
  return (
    <P icon="cpu" kicker="Engines" title={`${ready} of ${engines.length} ready`} desc="The agent CLIs you already have, with your own accounts. Clipy never stores passwords."
      actions={<button className="btn sm ghost" disabled={busy} onClick={() => void refresh()}><Icon name="retry" size={13} />{busy ? 'Looking…' : 'Check again'}</button>}>
      <div className="kp-cards">
        {engines.map((e) => {
          const m = ENGINE_META[e.id] || { by: '', mark: e.name[0], tint: '#999', install: '', site: '' };
          const st = !e.installed ? { t: 'Not installed', c: 'bad' } : e.signedIn === false ? { t: 'Signed out', c: 'warn' } : e.outdated ? { t: 'Needs an update', c: 'warn' } : { t: 'Ready', c: 'good' };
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
                    <Row label="Models">{Math.max(0, e.models.length - 1)}</Row>
                    <Row label="Agents using it">{users}</Row>
                  </Rows>
                  {e.signInHint && <p className={e.signedIn === false ? 'kp-note warn' : 'kp-note'}>{e.signInHint}</p>}
                  {e.outdated && <p className="kp-note warn">Agents work best from v{e.outdated.min}: older versions stop long commands and start without Clipy’s tools.</p>}
                  {e.installed && !isLinkedWorkspace && <div className="kp-actions">
                    <button className={`btn sm ${e.outdated ? 'primary' : 'ghost'}`} onClick={() => void api('POST', `/api/engines/${e.id}/terminal`, { action: 'update' })}>Update…</button>
                    <button className={`btn sm ${e.signedIn === false ? 'primary' : 'ghost'}`} onClick={() => void api('POST', `/api/engines/${e.id}/terminal`, { action: 'login' })}>{e.signedIn === false ? 'Sign in…' : 'Switch account…'}</button>
                  </div>}
                  {!e.installed && m.install && <Field label={isLinkedWorkspace ? 'To install on the host computer' : 'To install, in a terminal'}><input className="mono" readOnly value={m.install} onFocus={(ev) => ev.currentTarget.select()} /></Field>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="kp-note">New agents use the engine and effort you pick in <b>Agents</b>; each agent can change it in its Engine.</p>
    </P>
  );
}

// ── Chaves ──
const KEYS: { name: string; label: string; hint: string; group: 'engines' | 'voice' }[] = [
  { name: 'ANTHROPIC_API_KEY', label: 'Anthropic', hint: 'Claude Code with a key instead of a subscription', group: 'engines' },
  { name: 'OPENAI_API_KEY', label: 'OpenAI', hint: 'OpenAI models in OpenCode, and voice (dictation and calls)', group: 'engines' },
  { name: 'OPENROUTER_API_KEY', label: 'OpenRouter', hint: 'many models with a single key', group: 'engines' },
  { name: 'GEMINI_API_KEY', label: 'Google Gemini', hint: 'Gemini models in OpenCode', group: 'engines' },
  { name: 'GROQ_API_KEY', label: 'Groq', hint: 'fast inference and free voice (dictation and calls)', group: 'engines' },
];
function KeyRow({ k }: { k: typeof KEYS[number] }) {
  const set = useStore((s) => !!s.settings.keys[k.name]);
  const [draft, setDraft] = useState('');
  const [edit, setEdit] = useState(false);
  const save = async () => { await api('PUT', '/api/settings/keys', { name: k.name, value: draft }); setDraft(''); setEdit(false); };
  return (
    <div className="kp-key">
      <Row label={k.label} hint={k.hint}>
        {set && !edit ? <><span className="kp-status good"><i />Saved</span><button className="btn sm ghost" onClick={() => void api('PUT', '/api/settings/keys', { name: k.name, value: '' })}>Remove</button></>
          : !edit ? <button className="btn sm" onClick={() => setEdit(true)}><Icon name="plus" size={13} />Add</button> : null}
      </Row>
      {edit && (
        <div className="kp-key-edit">
          <input className="kp-input mono" type="password" autoFocus autoComplete="off" placeholder={`Paste your ${k.label} key`} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && draft) void save(); if (e.key === 'Escape') setEdit(false); }} />
          <button className="btn sm ghost" onClick={() => setEdit(false)}>Cancel</button>
          <button className="btn sm primary" disabled={!draft} onClick={() => void save()}>Save</button>
        </div>
      )}
    </div>
  );
}
function Chaves() {
  const n = useStore((s) => Object.values(s.settings.keys).filter(Boolean).length);
  if (isLinkedWorkspace) return <P icon="key" kicker="Keys" title="On the host computer" desc="Manage API keys and shared tools on the computer running this workspace." />;
  return (
    <P icon="key" kicker="Keys" title={n ? `${n} ${n === 1 ? 'key saved' : 'keys saved'}` : 'No keys'} desc="You only need these to use APIs instead of your subscriptions. They live in ~/.clipy/keys.json and the app never shows them again.">
      <Sec label="Providers">
        <div className="kp-keys">{KEYS.map((k) => <KeyRow key={k.name} k={k} />)}</div>
      </Sec>
      <Sec label="Apps for every agent">
        <Embedded.Provider value={true}><AppsList /></Embedded.Provider>
        <p className="kp-note">Every agent gets these in new conversations. For one agent only, use that agent’s Apps.</p>
      </Sec>
    </P>
  );
}

// ── Telemóvel ──
interface PairInfo { display: string; expiresAt: number; apk?: boolean; links: { url: string; kind: string; svg: string; app?: string; apk?: string }[] }
type Via = 'app' | 'web';
const KIND: Record<string, string> = { lan: 'Home network', tailscale: 'Tailscale', private: 'Private tunnel', cloudflare: 'Cloudflare Access' };
const seenAgo = (t: number | null) => {
  if (!t) return 'never connected';
  const s = (Date.now() - t) / 1000;
  return s < 90 ? 'connected now' : s < 3600 ? `seen ${Math.round(s / 60)} min ago` : s < 86400 ? `seen ${Math.round(s / 3600)} h ago` : `seen ${new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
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
  useEffect(() => { if (isLinkedWorkspace) return; api<{ url: string; svg: string }>('GET', '/api/phone/install-qr').then(setInst).catch(() => undefined); }, []);
  const load = () => api<PhoneAccess>('GET', '/api/phone-access').then(setAcc).catch(() => undefined);
  useEffect(() => { if (isLinkedWorkspace) return; void load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (acc && acc.devices.length > known.current) setPair(null);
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
  if (isLinkedWorkspace) return <P icon="screen" kicker="Linked devices" title="Linked workspace"
    desc="This desktop window uses the agents and conversations on your other computer.">
    {isDesktop && <Sec label="Synced workspace"><WorkspaceSync /></Sec>}
    <WorkspaceLink />
    <div><button className="btn sm" onClick={() => void desktop?.localWorkspace()}>Open local workspace</button></div>
  </P>;
  return (
    <P icon="phone" kicker="Linked devices" title={!acc ? 'Your phone and PCs' : n ? `${n} ${n === 1 ? 'phone' : 'phones'} linked` : acc.enabled ? 'Ready to pair' : 'Phone access off'}
      desc="Talk to your agents and approve requests from your home network or a private tunnel.">
      {isDesktop && <Sec label="Synced workspace"><WorkspaceSync /></Sec>}
      <Sec label="Invite another PC"><InviteDesktop access={acc} loading={!acc} enabled={() => toggle(true)} /></Sec>
      {isDesktop && <Sec label="Connect to another computer"><WorkspaceLink /></Sec>}
      <Sec label="1 · Install the Android app">
        <div className="kp-pair">
          <button className="kp-qr" title="Open the Android app page" onClick={() => inst && openExternal(inst.url)} dangerouslySetInnerHTML={{ __html: inst?.svg || '' }} />
          <div className="kp-pair-t">
            <span className="kp-kick">With your phone’s camera</span>
            <b className="kp-step-t">Open the app page and install</b>
            <p>Takes you to <b className="kp-mono">{inst ? inst.url.replace('https://', '') : '…'}</b>, with the APK and the steps. Android asks once to let the browser install apps.</p>
            <span className="kp-links">
              <button className="btn sm" onClick={() => inst && openExternal(inst.url)}>Open the page</button>
              {pair?.apk && link && <button className="btn sm ghost" onClick={() => openExternal(`${link.url}/clipy.apk`)}>Download from this computer</button>}
            </span>
          </div>
        </div>
        <p className="kp-note">On iPhone there’s nothing to install: in step 3 pick <b>iPhone / browser</b>.</p>
      </Sec>
      <Rows>
        <Toggle label="2 · Device access" hint="Lets your other devices access this workspace, with one key per device. Use Cloudflare Access for an encrypted connection away from home." on={!!acc?.enabled} onChange={(v) => !busy && void toggle(v)} />
        {acc?.enabled && <Toggle label="Show the screen on the phone" hint="Paired phones can watch this screen live (in Shown) to follow what your agents do. View only: they can’t control anything." on={screenOn} onChange={(v) => void patch({ phoneScreen: v })} />}
      </Rows>
      {(err || acc?.tunnelError) && <p className="kp-note warn">{err || acc?.tunnelError}</p>}
      {acc?.enabled && (
        <>
          {!acc.urls.length && <p className="kp-note warn">No network found. Connect the computer to Wi-Fi and come back.</p>}
          <Sec label="3 · Connect with the QR" aside={<button className="btn sm primary" disabled={busy || !acc.urls.length} onClick={() => void start()}>{pair ? 'New code' : 'Pair'}</button>}>
            {!pair && <p>Creates a code that lasts 5 minutes and works once.</p>}
            {pair && link && (
              <>
                <Pills value={via} onChange={setVia} options={[{ id: 'app' as Via, label: 'Android app' }, { id: 'web' as Via, label: 'iPhone / browser' }]} />
                <div className="kp-pair">
                  <div className="kp-qr" dangerouslySetInnerHTML={{ __html: qr }} />
                  <div className="kp-pair-t">
                    {(
                      <>
                        <span className="kp-kick">Code</span>
                        <b className="kp-paircode">{pair.display}</b>
                        <span className="kp-mono" style={{ color: 'var(--c-text-3)' }}>expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
                        <p>{via === 'app' && link.kind === 'cloudflare' ? <>In the updated Android app, tap <b>Scan the QR</b>, then sign in with the email allowed in Cloudflare Access.</> : via === 'app' ? <>In the app, tap <b>Scan the QR</b>: it connects to this computer, with the same agents. Or type <b className="kp-mono">{link.url.replace('http://', '')}</b> and the code in the app.</> : <>Scan the QR, or open <b className="kp-mono">{link.url}</b> in a browser, then type the code.</>}</p>
                        {link.kind === 'cloudflare' && via === 'web' && <p>Sign in to Cloudflare Access. Type the code shown here after signing in.</p>}
                        {link.kind === 'private' && <p>Connect your phone to the private network before scanning.</p>}
                      </>
                    )}
                  </div>
                </div>
                {pair.links.length > 1 && <Pills value={String(pick)} onChange={(v) => setPick(Number(v))} options={pair.links.map((l, i) => ({ id: String(i), label: KIND[l.kind] || l.kind }))} />}
              </>
            )}
          </Sec>
          <Sec label="Paired">
            {!n && <p>None yet.</p>}
            <div className="kp-list">{acc.devices.map((d) => (
              <Item key={d.id} icon={<Icon name="phone" size={14} />} title={d.name} meta={`${seenAgo(d.lastSeen)} · since ${new Date(d.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`}
                right={<span role="button" tabIndex={0} className="btn sm ghost" onClick={async () => { try { setAcc(await api<PhoneAccess>('DELETE', `/api/phone-access/devices/${d.id}`)); } catch (e) { setErr((e as Error).message); } }}>Remove</span>} />
            ))}</div>
          </Sec>
        </>
      )}
    </P>
  );
}

// ── Aparência ──
const THEMES: { id: ThemeId; name: string; sub: string; colors: [string, string, string] }[] = [
  { id: 'brasa', name: 'Ember', sub: 'Warm, almost black', colors: ['#0a0908', '#2c2a22', '#ffb04d'] },
  { id: 'noite', name: 'Starry night', sub: 'Dark blue with stars', colors: ['#080a14', '#1d2543', '#ffc46b'] },
  { id: 'por-do-sol', name: 'Sunset', sub: 'Dark plum, orange horizon', colors: ['#10080b', '#3a2030', '#ff7a3d'] },
  { id: 'aurora', name: 'Aurora', sub: 'Dark green, distant lights', colors: ['#040d0a', '#17362d', '#29f2a6'] },
  { id: 'oceano', name: 'Ocean', sub: 'Deep petrol blue', colors: ['#030c11', '#12303f', '#5fd0f0'] },
];
function Aparencia() {
  const s = useStore((s) => s.settings);
  const cur = THEMES.find((t) => t.id === s.theme) || THEMES[0];
  return (
    <P icon="sparkle" kicker="Appearance" title={cur.name} desc="The sky behind your agents changes the whole app.">
      <div className="kp-themes">
        {THEMES.map((t) => (
          <button key={t.id} className={`kp-theme ${s.theme === t.id ? 'on' : ''}`} onClick={() => void patch({ theme: t.id })} aria-pressed={s.theme === t.id}>
            <span className="kp-theme-prev" style={{ background: `radial-gradient(120% 90% at 50% 120%, ${t.colors[2]}55, transparent 60%), linear-gradient(160deg, ${t.colors[0]} 45%, ${t.colors[1]})` }}>
              <Face shape="clip" color="#e6e8eb" size={40} paused />
            </span>
            <span className="kp-theme-t"><b>{t.name}</b><em>{s.theme === t.id ? 'in use' : t.sub}</em></span>
          </button>
        ))}
      </div>
      <Rows>
        <Row label="Typeface"><Pills value={s.font} options={[{ id: 'geist', label: 'Clipy' }, { id: 'system', label: 'System' }, { id: 'mono', label: 'Mono' }]} onChange={(v) => void patch({ font: v })} /></Row>
        <Row label="Text size"><div className="kp-range"><input type="range" min={12} max={18} value={s.fontSize} onChange={(e) => void patch({ fontSize: Number(e.target.value) })} /><b className="kp-mono">{s.fontSize}px</b></div></Row>
        <Toggle label="Reduce motion" hint="Stops the sky, the particles and animations." on={s.reduceMotion} onChange={(v) => void patch({ reduceMotion: v })} />
      </Rows>
    </P>
  );
}

// ── Chat e avisos ──
function ChatAvisos() {
  const s = useStore((s) => s.settings);
  return (
    <P icon="chat" kicker="Chat & alerts" title={s.notifications ? 'Alerts on' : 'No alerts'}>
      <Sec label="Work steps">
        <Tiles value={s.toolSteps} onChange={(v) => void patch({ toolSteps: v })} options={[{ id: 'collapsed', label: 'Collapsed', icon: 'chevDown' }, { id: 'expanded', label: 'Expanded', icon: 'clipboard' }, { id: 'hidden', label: 'Hidden', icon: 'eye' }]} />
        <p>The tools the agent uses between replies.</p>
      </Sec>
      <Rows>
        <Row label="Send with"><Pills value={s.sendKey} options={[{ id: 'enter', label: 'Enter' }, { id: 'mod-enter', label: isMac ? '⌘ Enter' : 'Ctrl Enter' }]} onChange={(v) => void patch({ sendKey: v })} /></Row>
        <Toggle label="System notifications" hint="When an agent needs you, finishes or fails while the window is hidden." on={s.notifications} onChange={(v) => void patch({ notifications: v })} />
        <Toggle label="Sounds" hint="A soft sound when an agent needs you." on={s.sounds} onChange={(v) => void patch({ sounds: v })} />
      </Rows>
    </P>
  );
}

// ── Agentes (comportamento por omissão) ──
function Agentes() {
  const s = useStore((s) => s.settings);
  const engines = useStore((s) => s.engines);
  return (
    <P icon="sliders" kicker="Agents" title={`${s.parallelThreads} working at once`} desc="How your agents work, and what new ones start with.">
      <Sec label="New agents">
        <Tiles value={s.defaultEngine} onChange={(v) => void patch({ defaultEngine: v })} options={engines.map((e) => ({ id: e.id, label: e.name, icon: 'cpu' as IconName, sub: e.installed ? 'installed' : 'not installed' }))} />
        <Pills value={s.defaultEffort} options={[{ id: 'low', label: 'Low effort' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }, { id: 'xhigh', label: 'Extra high' }, { id: 'max', label: 'Max' }]} onChange={(v) => void patch({ defaultEffort: v })} />
      </Sec>
      <Rows>
        <Row label="Parallel conversations" hint="The rest wait their turn."><div className="kp-range"><input type="range" min={1} max={12} value={s.parallelThreads} onChange={(e) => void patch({ parallelThreads: Number(e.target.value) })} /><b className="kp-mono">{s.parallelThreads}</b></div></Row>
        <Toggle label="Retry on failure" hint="Retries once, 3 s later, when the error is temporary." on={s.autoRetry} onChange={(v) => void patch({ autoRetry: v })} />
        <Toggle label="Clipy handles failures" hint="When an agent’s work stops with an error, Clipy is told in its Incidents conversation and retries it or tells you what’s missing." on={s.incidentsToClipy} onChange={(v) => void patch({ incidentsToClipy: v })} />
        <Row label="Messages while they work" hint="Right away: the agent reads it at its next step. You can still choose each time."><Pills value={s.midTurn} options={[{ id: 'steer', label: 'Right away' }, { id: 'queue', label: 'Wait in line' }]} onChange={(v) => void patch({ midTurn: v })} /></Row>
        <Toggle label="Shorten long conversations" hint="When a big conversation goes quiet, its older part becomes a summary, so picking it up later costs much less. You keep reading it all." on={s.compactIdle} onChange={(v) => void patch({ compactIdle: v })} />
        <Toggle label="Tidy memory at night" hint="Once a day, when nobody is working, repeated notes in an agent’s memory become one. The originals go to its archive." on={s.tidyMemory} onChange={(v) => void patch({ tidyMemory: v })} />
        <Row label="Archive idle conversations"><Pills value={String(s.archiveAfterDays)} options={[{ id: '0', label: 'Never' }, { id: '30', label: '30 d' }, { id: '90', label: '90 d' }, { id: '180', label: '180 d' }]} onChange={(v) => void patch({ archiveAfterDays: Number(v) })} /></Row>
        {isDesktop && !isLinkedWorkspace && <Toggle label="Open Clipy at login" on={s.launchAtLogin} onChange={(v) => { void patch({ launchAtLogin: v }); void desktop?.setLaunchAtLogin?.(v); }} />}
      </Rows>
      <SobreTi />
    </P>
  );
}

// ── Uso ──
const fmtTok = (n: number) => (n < 1000 ? String(n) : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : `${Math.round(n / 1000)}k`);
const fmtUsd = (n: number) => `$${n < 10 ? n.toFixed(2) : Math.round(n)}`;
const fmtDay = (ts: number) => new Date(ts).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const LIMIT_PRESETS = [2_000_000, 5_000_000, 10_000_000, 20_000_000];

function Uso() {
  const agents = useStore((s) => s.agents);
  const usesCodex = agents.some((a) => a.engine === 'codex');
  const s = useStore((s) => s.settings);
  const [u, setU] = useState<UsageReport | null>(null);
  useEffect(() => { void api<UsageReport>('GET', '/api/usage').then(setU); }, [s.weeklyTokenLimit]);
  const rows = agents.map((a) => ({ a, ...(u?.agents[a.id] || { turns: 0, tokens: 0, costUsd: 0, estimated: false }) })).filter((r) => r.turns).sort((x, y) => y.tokens - x.tokens);
  const models = Object.entries(u?.models || {}).sort((x, y) => y[1].costUsd - x[1].costUsd);
  // quanto da entrada veio da cache: é o número que mostra se os prompts estão estáveis
  const inTotals = models.reduce((t, [, x]) => ({ read: t.read + x.cacheRead, all: t.all + x.input + x.cacheRead + x.cacheWrite }), { read: 0, all: 0 });
  const cacheShare = inTotals.all ? Math.round((inTotals.read / inTotals.all) * 100) : null;
  const max = Math.max(1, ...rows.map((r) => r.tokens));
  const w = u?.week;
  const pct = Math.round((w?.pct || 0) * 100);
  const tone = pct >= 90 ? 'var(--c-red, #ff8a94)' : pct >= 70 ? 'var(--c-amber)' : 'var(--c-mint)';
  const estimated = rows.some((r) => r.estimated);
  return (
    <P icon="gauge" kicker="Usage" title={w?.start ? `${pct}% of your local target` : 'No usage this week'}
      desc={`Read from the conversations. ${estimated ? 'Costs are estimated from API prices (a subscription doesn’t bill per token).' : ''}`}>
      <Sec label="Local token target" aside={w?.resetsAt ? <span className="kp-mono">resets {fmtDay(w.resetsAt)}</span> : undefined}>
        <div className="kp-week">
          <div className="kp-week-bar" role="meter" aria-valuemin={0} aria-valuemax={w?.limit || 1} aria-valuenow={w?.tokens || 0} aria-label="Tokens used this week">
            <i style={{ width: `${Math.max(pct ? 1.5 : 0, pct)}%`, background: tone }} />
          </div>
          <div className="kp-week-legend"><b>{fmtTok(w?.tokens || 0)}</b><span> of {fmtTok(w?.limit || s.weeklyTokenLimit)} tokens</span><em>{w?.costUsd ? `≈ ${fmtUsd(w.costUsd)}` : ''}</em></div>
        </div>
        <Row label="Weekly target" hint="Your tracking target counts input, output and cache writes across engines. Cached reads are excluded.">
          <Pills value={String(s.weeklyTokenLimit)} options={[...new Set([...LIMIT_PRESETS, s.weeklyTokenLimit])].sort((a, b) => a - b).map((n) => ({ id: String(n), label: fmtTok(n) }))} onChange={(v) => void patch({ weeklyTokenLimit: Number(v) })} />
        </Row>
        {!!u?.weeks.length && (
          <div className="kp-weeks" aria-label="Previous weeks">{u.weeks.slice(0, 6).reverse().map((x) => (
            <div key={x.start} title={`${fmtDay(x.start)} → ${fmtTok(x.tokens)} · ${fmtUsd(x.costUsd)}`}>
              <span><i style={{ height: `${Math.min(100, (x.tokens / Math.max(1, s.weeklyTokenLimit)) * 100)}%` }} /></span>
              <em>{new Date(x.start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</em>
            </div>
          ))}</div>
        )}
      </Sec>
      {usesCodex && <>
      <Sec label={`Codex plan ${u?.codexPlan?.plan || ''}`.trim()}>
        {u?.codexPlan?.windows.length ? u.codexPlan.windows.map((w, i) => (
          <Row key={i} label={w.minutes === 300 ? '5-hour window' : w.minutes === 10080 ? 'Weekly window' : w.minutes ? `${w.minutes}-minute window` : 'Window duration unavailable'}
            hint={w.resetsAt ? `Resets ${fmtDay(w.resetsAt)}` : 'Reset time unavailable'}>
            {w.usedPercent == null ? 'Usage unavailable' : `${w.usedPercent}% used`}
          </Row>
        )) : <p>Plan usage unavailable.</p>}
      </Sec>
      <Sec label="Codex usage in Clipy / 7 days">
        <Row label="Recorded tokens" hint="Includes cached input and output.">{u?.codex.measuredTurns ? u.codex.tokens.toLocaleString() : 'Unavailable'}</Row>
        <Row label="Estimated credits at Standard speed" hint="Based on recorded input, cached input and output.">{u?.codex.measuredTurns && u.codex.credits != null ? u.codex.credits.toLocaleString(undefined, { maximumSignificantDigits: 4 }) : 'Unavailable'}</Row>
        {!!u?.codex.missingTurns && <p>Usage unavailable for {u.codex.missingTurns} additional replies.</p>}
      </Sec>
      </>}
      {!!u?.plan.length && (
        <Sec label="Claude plan · as Claude Code reports it">
          <Rows>{u.plan.map((l) => (
            <Row key={l.type} label={/five|5/.test(l.type) ? '5-hour window' : /seven|week/.test(l.type) ? 'Weekly window' : l.type.replace(/_/g, ' ')}
              hint={l.resetsAt ? `resets ${fmtDay(l.resetsAt)}` : undefined}>
              <span className={`kp-plan ${l.status}`}>{l.status === 'rejected' ? 'Limit reached' : l.status === 'allowed_warning' ? 'Close to the limit' : 'OK'}</span>
            </Row>
          ))}</Rows>
        </Sec>
      )}
      <div className="kp-stats">
        <div><b>{u?.totals.turns ?? 0}</b><span>replies · 7 d</span></div>
        <div><b>{fmtTok(u?.totals.tokens || 0)}</b><span>tokens excluding cache reads</span></div>
        <div><b>{u?.totals.costUsd ? fmtUsd(u.totals.costUsd) : '—'}</b><span>{estimated ? 'est. cost' : 'cost'}</span></div>
        <div title="Share of input read from the provider’s prompt cache. Cached input costs about a tenth of fresh input."><b>{cacheShare === null ? '—' : `${cacheShare}%`}</b><span>input from cache</span></div>
      </div>
      {!!models.length && (
        <Sec label="By model · 7 days">
          <div className="kp-list">{models.map(([m, x]) => (
            <div key={m} className="kp-use kp-model">
              <b>{m}</b>
              <em className="kp-mono">{fmtTok(x.input)} in · {fmtTok(x.output)} out · {fmtTok(x.cacheRead)} cache</em>
              <b className="kp-mono">{x.costUsd ? fmtUsd(x.costUsd) : 'Unavailable'}</b>
            </div>
          ))}</div>
        </Sec>
      )}
      <Sec label="By agent · 7 days">
        {!rows.length && <Empty icon="gauge">No replies in the last 7 days.</Empty>}
        <div className="kp-list">{rows.map(({ a, turns, tokens, costUsd }) => (
          <div key={a.id} className="kp-use">
            <Face shape={a.shape} color={a.color} size={28} paused />
            <b>{a.name}</b>
            <span className="kp-meter"><i style={{ width: `${(tokens / max) * 100}%`, background: a.color }} /></span>
            <em className="kp-mono">{turns} · {fmtTok(tokens)} · {costUsd ? fmtUsd(costUsd) : 'cost unavailable'}</em>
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
  useEffect(() => {
    if (isLinkedWorkspace) return;
    void api<{ home: string }>('GET', '/api/data-dir').then((d) => setDir(d.home));
    void api<typeof list>('GET', '/api/activity').then(setList);
  }, []);
  if (isLinkedWorkspace) return <P icon="folder" kicker="Data" title="On the host computer" desc="Agents, conversations and settings are stored on the computer running this workspace. Manage backups there." />;
  return (
    <P icon="folder" kicker="Data" title="On your computer" desc="Agents, conversations, routines and settings stay right here.">
      <Rows>
        <Row label="Data folder" hint={<span className="kp-mono">{dir}</span>}>{isDesktop && dir && <button className="btn sm ghost" onClick={() => openPath(dir)}>Open</button>}</Row>
        <Row label="Export everything" hint="A JSON file in your Downloads folder. API keys, app connection secrets and paired devices are left out; known key formats in chats are removed."><button className="btn sm" onClick={async () => { const r = await api<{ file: string }>('POST', '/api/backup'); setMsg(r.file); }}>Export</button></Row>
      </Rows>
      {msg && <p className="kp-note">Saved to <span className="kp-mono">{msg}</span></p>}
      <Sec label="Log">
        {list && !list.length && <Empty icon="clipboard">Nothing logged yet.</Empty>}
        <div className="kp-list">{list?.slice(0, 60).map((e) => (
          <Item key={e.id} icon={<Icon name={e.kind === 'approval' ? 'shield' : e.kind === 'agent' ? 'users' : e.kind === 'channel' ? 'chat' : 'sliders'} size={14} />} title={e.text}
            right={new Date(e.ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} />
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
    <P icon="info" kicker="About" title={`Clipy v${host.version}`}>
      <div className="kp-about">
        <img className="kp-about-mark" src="./logo-mark.svg" alt="Clipy" height={96} />
        <div><b>Agents that stick with you.</b><p>Nothing leaves your computer beyond what the engines themselves send to their providers.</p></div>
      </div>
      <Rows>
        <Row label="Clipy tour" hint="Shows you around the app again."><button className="btn sm" onClick={startTour}>Take the tour</button></Row>
      </Rows>
      <Updates version={host.version} />
      <Sec label="Shortcuts">
        <div className="kp-keys-list">
          {[[`${mod} K`, 'Search anything'], [`${mod} N`, 'New agent'], ['Esc', 'Back'], ['← ↑ → ↓', 'Move the map'], ['+ −', 'Zoom in and out'], ['0', 'Fit everything'], [`${mod} ⇧ Space`, 'Quick bar, over any app']].map(([k, d]) => (
            <div key={k}><span>{d}</span><kbd>{k}</kbd></div>
          ))}
        </div>
      </Sec>
    </P>
  );
}
