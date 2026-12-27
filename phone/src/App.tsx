import { CallLayer } from './CallScreen.tsx';
import { startCall } from './call.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Agent } from '../../shared/types.ts';
import { Face } from '../../app/src/ui/Face.tsx';
import { Chat, ApprovalCard, QuestionCard } from './Chat.tsx';
import { Pair } from './Pair.tsx';
import { ScreenLive, Shown } from './Shown.tsx';
import { TabBar } from './Tabs.tsx';
import { Lens } from './Lens.tsx';
import { Splash } from './Splash.tsx';
import { AlertsInvite, askNative, LockPreview, nativeAlerts, useNative } from './Native.tsx';
import { useFlip } from './motion.ts';
import { BackBtn, Icon, STATE_TEXT, stateOf } from './ui.tsx';
import {
  agentOf, back, call, forget, getState, lastOf, open, pendingOf, setTeam, unreadOf, useStore,
} from './store.ts';

function greeting(name: string) {
  const h = new Date().getHours();
  const g = h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return name ? `${g}, ${name}` : g;
}

const Badge = ({ n, className = '' }: { n: number; className?: string }) => (n > 0 ? <i className={`badge ${className}`}>{n > 99 ? '99+' : n}</i> : null);

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Ícones da app (traço, 24×24) */
const IC = {
  call: 'M7 3.8h3l1.3 4-2.1 1.5a11.5 11.5 0 0 0 5.5 5.5l1.5-2.1 4 1.3v3a2 2 0 0 1-2.2 2A15.8 15.8 0 0 1 5 6a2 2 0 0 1 2-2.2z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  shown: 'M4 5h16v14H4z M4 15l5-5 4 4 2-2 5 5',
  screen: 'M3.5 5h17v11h-17z M9 20h6 M12 16v4',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M12 3v2.5 M12 18.5V21 M3 12h2.5 M18.5 12H21 M5.6 5.6l1.8 1.8 M16.6 16.6l1.8 1.8 M5.6 18.4l1.8-1.8 M16.6 7.4l1.8-1.8',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M20 20l-4.8-4.8',
  home: 'M4 11l8-6.5 8 6.5 M6 9.5V19h12V9.5',
  chev: 'M9 6l6 6-6 6',
  write: 'M4.5 5.5h15v10h-9l-4.5 3.5v-3.5h-1.5z',
};

/** O Clipy vivo no topo do início (o mesmo motor da intro, sem chão). */
function HeroClip() {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const I = (window as unknown as { ClipyIntro?: { mount: (c: HTMLCanvasElement, o: object) => { stop: () => void } } }).ClipyIntro;
    const it = cv.current && I ? I.mount(cv.current, { frac: 0.82, cy: 0.5, noFloor: true }) : null;
    return () => it?.stop();
  }, []);
  return <canvas ref={cv} className="h-clip" aria-hidden="true" />;
}

function Home() {
  const s = useStore((x) => x);
  const [q, setQ] = useState('');
  const team = s.teams.find((t) => t.id === s.team);
  const pending = pendingOf(s);
  const central = s.agents.find((a) => a.central);
  const working = s.agents.filter((a) => ['work', 'talk'].includes(stateOf(s, a.id)));
  const asking = s.agents.filter((a) => stateOf(s, a.id) === 'ask');
  const agents = useMemo(() => {
    const f = q.trim().toLowerCase();
    const list = (s.team === 'home' ? s.agents : s.agents.filter((a) => a.teamId === s.team)).filter((a) => !f || a.name.toLowerCase().includes(f) || (a.role || '').toLowerCase().includes(f));
    const rank = (a: Agent) => (stateOf(s, a.id) === 'ask' ? 0 : ['work', 'talk'].includes(stateOf(s, a.id)) ? 1 : a.central ? 2 : 3);
    return [...list].sort((a, b) => rank(a) - rank(b));
  }, [s.agents, s.team, s.live, q]);
  const rows = useFlip<HTMLElement>(agents.map((a) => a.id).join());
  const busy = s.agents.filter((a) => ['work', 'talk', 'ask'].includes(stateOf(s, a.id)) && !a.central).slice(0, 5);
  const chans = s.channels.filter((c) => (s.team === 'home' ? true : c.memberIds.length > 0 && c.memberIds.every((m) => agentOf(s, m)?.teamId === s.team)));
  const roleOf = (a: Agent) => (a.central ? 'Central' : s.teams.find((t) => t.id === a.teamId)?.chiefId === a.id ? 'Chief' : s.teams.find((t) => t.id === a.teamId)?.name || a.role);

  return (
    <div className="home">
      <div className="home-scroll">
        <header className="h-top">
          <label className="h-search"><Icon d={IC.search} size={16} /><input placeholder="Search agents" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        </header>

        <section className="h-hero">
          <div className="h-stage">
            <HeroClip />
            {/* quem está a trabalhar anda à volta do Clipy; tocar abre a conversa */}
            {busy.map((a, i) => (
              <button key={a.id} className={`orb ${stateOf(s, a.id) === 'ask' ? 'ask' : ''}`} style={{ animationDelay: `${-18 * (i / busy.length)}s`, ['--c' as string]: a.color, ['--n' as string]: 100 * (i / busy.length) }} aria-label={`${a.name}, ${STATE_TEXT[stateOf(s, a.id)]}`} onClick={() => open({ kind: 'chat', key: a.id })}>
                <Face shape={a.shape} color={a.color} size={44} state={stateOf(s, a.id)} />
              </button>
            ))}
          </div>
          <span className="h-kick">{greeting(s.profile.name)}</span>
          <h1 className="h-title" key={`${asking.length}-${working.length}`}>{asking.length ? `${asking.length === 1 ? 'Someone needs' : `${asking.length} need`} you` : working.length ? `${working.length === 1 ? 'One agent' : `${working.length} agents`} working` : 'All quiet'}</h1>
          <span className={`h-pc ${s.status}`}><i />{s.status === 'online' ? `Connected to ${s.computer ? `${s.computer}’s PC` : 'your computer'}` : 'Connecting to your computer…'}</span>
        </section>

        <div className="h-actions">
          <button onClick={() => central && void startCall(central.id)} disabled={!central}><span><Icon d={IC.call} size={21} /></span>Talk</button>
          <button onClick={() => central && open({ kind: 'chat', key: central.id })} disabled={!central}><span><Icon d={IC.write} size={21} /></span>Write</button>
          <button onClick={() => open({ kind: 'screen' })}><span><Icon d={IC.screen} size={21} /></span>See the screen</button>
        </div>

        {pending.length > 0 && (
          <button className="h-card h-need" onClick={() => open({ kind: 'approvals' })}>
            <span className="h-need-ic">!</span>
            <span className="h-need-t"><b>{plural(pending.length, 'request waiting for you', 'requests waiting for you')}</b><em>{pending.slice(0, 2).map((p) => `${agentOf(s, p.agentId)?.name}: ${p.item.title}`).join(' · ')}</em></span>
            <Icon d={IC.chev} size={18} />
          </button>
        )}

        <AlertsInvite />

        {s.teams.length > 0 && (
          <div className="h-chips">
            <button className={s.team === 'home' ? 'on' : ''} onClick={() => setTeam('home')}>All</button>
            {s.teams.map((t) => <button key={t.id} className={s.team === t.id ? 'on' : ''} onClick={() => setTeam(t.id)}><i style={{ background: t.color }} />{t.name}</button>)}
          </div>
        )}

        <section className="h-card" ref={rows}>
          <div className="h-card-h"><b>{team ? team.name : 'Agents'}</b><span>{plural(agents.length, 'agent', 'agents')}</span></div>
          {agents.map((a, ai) => {
            const u = unreadOf(s, a.id);
            const st = stateOf(s, a.id);
            const active = st === 'work' || st === 'talk';
            return (
              <button key={a.id} data-flip={a.id} className="h-row" style={{ animationDelay: `${ai * 25}ms` }} onClick={() => open({ kind: 'chat', key: a.id })}>
                <span className="h-face" data-face={a.id} style={{ background: `${a.color}1f` }}><Face shape={a.shape} color={a.color} size={40} state={st} chief={s.teams.find((t) => t.id === a.teamId)?.chiefId === a.id} /></span>
                <span className="h-row-t">
                  <b>{a.name}<em style={{ color: a.color }}>{roleOf(a)}</em></b>
                  <span className={active ? 'live' : st === 'ask' ? 'ask' : ''}>{st === 'ask' ? 'needs you' : active ? s.live[a.id]?.label || STATE_TEXT[st] : lastOf(s, a.id)}</span>
                </span>
                {u > 0 ? <Badge n={u} className={st === 'ask' ? '' : 'soft'} /> : active ? <i className="h-dot" style={{ background: a.color }} /> : null}
              </button>
            );
          })}
          {!agents.length && (s.status === 'online' ? <p className="empty">{q ? 'No one by that name.' : 'No agents yet. Create them on your computer.'}</p> : (
            <div className="skel" aria-label="Loading" role="status">{[0, 1, 2, 3].map((i) => <div key={i} style={{ animationDelay: `${i * 0.12}s` }}><i /><span><b /><u /></span></div>)}</div>
          ))}
        </section>

        {chans.length > 0 && (
          <section className="h-card">
            <div className="h-card-h"><b>Channels</b><span>{chans.length}</span></div>
            {chans.map((c) => (
              <button key={c.id} className="h-row" onClick={() => open({ kind: 'chat', key: c.id })}>
                <span className="h-face hash">#</span>
                <span className="h-row-t"><b>{c.name}</b><span>{lastOf(s, c.id)}</span></span>
                <Badge n={unreadOf(s, c.id)} className="soft" />
              </button>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}

function Approvals() {
  const s = useStore((x) => x);
  const list = pendingOf(s);
  // o pedido respondido fica um instante a mostrar o que decidiste e só depois sai
  const [gone, setGone] = useState<ReturnType<typeof pendingOf>>([]);
  const was = useRef(list);
  const ids = list.map((p) => p.item.id).join();
  useEffect(() => {
    const left = was.current.filter((p) => !list.some((x) => x.item.id === p.item.id));
    was.current = list;
    if (!left.length) return;
    setGone((g) => [...g, ...left]);
    setTimeout(() => setGone((g) => g.filter((x) => !left.includes(x))), 1150);
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = [...list, ...gone.filter((g) => !list.some((p) => p.item.id === g.item.id))].sort((a, b) => b.item.ts - a.item.ts);
  return (
    <div className="screen tabpage">
      <header className="bar"><BackBtn /><b>Approvals</b></header>
      <div className="scroll pad">
        {!all.length && <div className="calm"><img src="./logo-mark.svg" alt="" height={92} /><b>All caught up</b><span>When an agent needs your permission or an answer, it shows up here and in the bar below.</span></div>}
        {all.map((p) => {
          const left = !list.includes(p);
          const now = s.items[p.threadId]?.find((x) => x.id === p.item.id);
          const a = agentOf(s, p.agentId);
          if (!a) return null;
          const where = s.threads.find((t) => t.id === p.threadId)?.title || '';
          return (
            <div key={p.item.id} className={`card appr-card ${left ? 'leaving' : ''}`}>
              <div className="appr-who"><Face shape={a.shape} color={a.color} size={34} state="ask" /><b>{a.name}</b><span>{where}</span></div>
              {left ? <div className={`done ${now && 'status' in now && now.status === 'denied' ? 'denied' : 'allowed'}`}>{now && 'status' in now && now.status === 'denied' ? '✕ Denied' : '✓ Answered'}</div> : p.item.kind === 'approval' ? <ApprovalCard threadId={p.threadId} item={p.item} bare /> : <QuestionCard threadId={p.threadId} item={p.item} bare />}
              <button className="link" onClick={() => open({ kind: 'chat', key: a.id })}>Open conversation</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Settings() {
  const s = useStore((x) => x);
  const [sure, setSure] = useState(false);
  return (
    <div className="screen tabpage">
      <header className="bar"><BackBtn /><b>Settings</b></header>
      <div className="scroll pad">
        <div className="card set-card">
          <img className="set-mark" src="./logo-mark.svg" alt="Clipy" height={64} />
          <div><b>{s.computer ? `${s.computer}’s computer` : 'Your computer'}</b><span className={`conn ${s.status}`}>{s.status === 'online' ? 'connected' : s.status === 'connecting' ? 'connecting…' : 'offline, retrying'}</span></div>
        </div>
        <div className="sect nopad">This phone</div>
        <p className="note">Clipy talks to your computer over this connection. Agents keep working even with your phone locked; open the app to see what they did and approve.</p>
        <Alerts />
        {!nativeAlerts && <p className="note">To keep it on your home screen: in the browser menu choose <b>Add to Home screen</b> (on iPhone: Share → Add to Home Screen).</p>}
        {!sure
          ? <button className="btn danger" onClick={() => setSure(true)}>Forget this computer</button>
          : <div className="confirm"><p>You’ll have to pair again with a new code.</p><div><button className="btn" onClick={() => setSure(false)}>Cancel</button><button className="btn danger" onClick={forget}>Forget</button></div></div>}
        <p className="note dim">Clipy · {s.agents.length} agents</p>
      </div>
    </div>
  );
}

/** Avisos com a app fechada (Web Push): precisa de ligação segura e, no iPhone, da app no ecrã principal. */
function Alerts() {
  return nativeAlerts ? <NativeAlerts /> : <WebAlerts />;
}

/** Na app Android: um serviço do telemóvel fica ligado ao computador e mostra quem está a trabalhar. */
function NativeAlerts() {
  const now = useNative();
  const go = askNative;
  const toggle = () => {
    if (now?.alerts) void call('POST', '/p/live', {}).catch(() => undefined);
    go(now?.alerts ? 'on=0' : 'on=1');
  };
  return (
    <div className="card alerts">
      <LockPreview on={!!now?.alerts} />
      <div className="alerts-row">
        <div><b>Alerts and lock screen</b><span>See who is working on your lock screen, and hear when an agent needs you or finishes. Allowing something asks you to unlock first.</span></div>
        <button className={`switch ${now?.alerts ? 'on' : ''}`} role="switch" aria-checked={!!now?.alerts} aria-label="Alerts and lock screen" onClick={toggle}><i /></button>
      </div>
      {now?.alerts && !now.battery && <div className="alerts-tip"><span>Android may delay alerts to save battery.</span><button className="btn sm" onClick={() => go('battery=1')}>Keep them on time</button></div>}
    </div>
  );
}

function WebAlerts() {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const can = 'serviceWorker' in navigator && 'PushManager' in window && window.isSecureContext;
  const ios = /iPhone|iPad/.test(navigator.userAgent);
  const installed = matchMedia('(display-mode: standalone)').matches;
  const shell = /ClipyAndroid/.test(navigator.userAgent);
  useEffect(() => { if (can) void call<{ on: boolean }>('GET', '/p/push').then((r) => setOn(r.on)).catch(() => setOn(false)); }, [can]);
  const toggle = async () => {
    setBusy(true); setMsg('');
    try {
      const reg = await navigator.serviceWorker.ready;
      if (on) {
        await (await reg.pushManager.getSubscription())?.unsubscribe();
        await call('POST', '/p/push', { subscription: null });
        setOn(false);
        return;
      }
      if ((await Notification.requestPermission()) !== 'granted') { setMsg('Notifications are blocked for this site. Allow them in the browser settings.'); return; }
      const { key } = await call<{ key: string }>('GET', '/p/push');
      const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
      await call('POST', '/p/push', { subscription: sub.toJSON() });
      setOn(true);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return (
    <div className="card alerts">
      <div className="alerts-row">
        <div><b>Alerts with the app closed</b><span>When an agent needs you, finishes your task, or a routine has news. {ios ? 'Tap one to open Clipy and answer.' : 'Short requests can be allowed or denied right on the alert, so anyone who can touch your alerts can answer them.'}</span></div>
        {can && !(ios && !installed) && <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={!!on} aria-label="Alerts with the app closed" disabled={busy || on === null} onClick={() => void toggle()}><i /></button>}
      </div>
      {!can && shell && <p className="note dim">This version of the app can’t show alerts. <a className="link" href="/clipy.apk">Get the new one</a> and open it once.</p>}
      {!can && !shell && <p className="note dim">Needs the secure link: on your computer, Settings → Linked devices → private tunnel, then open Clipy on the phone from that link.</p>}
      {can && ios && !installed && <p className="note dim">On iPhone, add Clipy to the Home Screen first (Share → Add to Home Screen), then open it from there.</p>}
      {msg && <p className="note warn">{msg}</p>}
    </div>
  );
}

function Banner() {
  const status = useStore((x) => x.status);
  if (status === 'online' || status === 'pairing') return null;
  return <div className="banner" role="status">{status === 'connecting' ? 'Connecting to your computer…' : 'No connection to your computer. Retrying…'} {status === 'offline' && <button className="link" onClick={() => location.reload()}>Reconnect</button>}</div>;
}

const TAB_VIEWS = new Set(['nav', 'shown', 'approvals', 'settings']);

export function App() {
  const status = useStore((s) => s.status);
  const view = useStore((s) => s.view);
  const pending = useStore((s) => pendingOf(s).length);

  useEffect(() => { document.title = pending ? `(${pending}) Clipy` : 'Clipy'; }, [pending]);
  // o botão "voltar" do telemóvel volta no Clipy em vez de sair da app
  useEffect(() => {
    if (view.kind === 'nav') return;
    history.pushState({ clipy: true }, '');
    const onPop = () => { if (getState().view.kind !== 'nav') back(); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [view.kind === 'nav' ? 'nav' : view.kind === 'chat' ? `chat:${view.key}` : view.kind]);

  return (
    <div className="stage">
      <div className="phone">
        {status === 'pairing' ? <Pair /> : (
          <>
            <Banner />
            {view.kind === 'nav' && <Home />}
            {view.kind === 'approvals' && <Approvals />}
            {view.kind === 'chat' && <Chat key={view.key} cid={view.key} />}
            {view.kind === 'settings' && <Settings />}
            {view.kind === 'shown' && <Shown />}
            {view.kind === 'screen' && <ScreenLive />}
            {TAB_VIEWS.has(view.kind) && <TabBar />}
            <Lens />
            <CallLayer />
            <Splash />
          </>
        )}
      </div>
    </div>
  );
}
