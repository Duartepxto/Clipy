import { AgentTabs } from './agent/Revolver.tsx';
import { Sidebar } from './home/Sidebar.tsx';
import { Today } from './home/Today.tsx';
import { RoutinesPage, SettingsPageView } from './home/Pages.tsx';
import { ProjectPage } from './home/Project.tsx';
import { useEffect, useRef, useState } from 'react';
import { FilesPanel } from './agent/Panels.tsx';
import { EditorPanel, PhonePanel, TermPanel } from './agent/Tools.tsx';
import { ActivityTabsPanel, AppsTabsPanel, ApprovalsPanel, BrowserPanel, ComputerPanel, EnginePanel, MemoryPanel, ProfileTabsPanel, RoutinesPanel } from './agent/SystemPanels.tsx';
import { desktop, isDesktop, isLinkedWorkspace, isMac } from './bridge.ts';
import { ChatColumn } from './chat/Chat.tsx';
import { ChannelColumn, NewChannel } from './chat/Channel.tsx';
import { MapView } from './map/MapView.tsx';
import { NewAgent } from './overlays/NewAgent.tsx';
import { Onboarding } from './overlays/Onboarding.tsx';
import { Inbox, Palette } from './overlays/Overlays.tsx';
import { WorkspaceConnection } from './overlays/WorkspaceLink.tsx';
import { Tour, tourDone } from './overlays/Tour.tsx';
import { endCall } from './call.ts';
import { useCallClock } from './chat/Call.tsx';
import { Stage } from './stage/Stage.tsx';
import { Face } from './ui/Face.tsx';
import { Opening } from './overlays/Opening.tsx';
import { Icon } from './ui/Icon.tsx';
import { ChangesPanel } from './agent/Changes.tsx';
import { ActiveWork } from './overlays/ActiveWork.tsx';
import { api, closeFocus, closeSettings, colMax, getState, LIVE_PANELS, openAgent, openSettings, sendMessage, setColW, setUi, showArtifact, useStore } from './store.ts';
import type { Agent } from '../../shared/types.ts';

type PanelC = (p: { agent: Agent }) => React.ReactElement;
const PANELS: Record<string, PanelC> = {
  profile: ProfileTabsPanel, engine: EnginePanel, computer: ComputerPanel, apps: AppsTabsPanel, approvals: ApprovalsPanel, routines: RoutinesPanel,
  memory: MemoryPanel, activity: ActivityTabsPanel, files: FilesPanel, editor: EditorPanel, term: TermPanel, browser: BrowserPanel, phone: PhonePanel, changes: ChangesPanel,
} as Record<string, PanelC>;

export function App() {
  const loaded = useStore((s) => s.loaded);
  const connected = useStore((s) => s.connected);
  const onboarded = useStore((s) => s.profile.onboarded);
  const profileName = useStore((s) => s.profile.name);
  const ui = useStore((s) => s.ui);
  const agents = useStore((s) => s.agents);
  const artifacts = useStore((s) => s.artifacts);
  const live = useStore((s) => s.live);
  const channels = useStore((s) => s.channels);
  const projects = useStore((s) => s.projects);
  const focus = agents.find((a) => a.id === ui.focus) || null;
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight });
  const narrow = win.w < 900;
  const [tour, setTour] = useState(false);
  // #noopen salta a abertura (gravações e ligações diretas)
  const [opened, setOpened] = useState(() => location.hash.includes('noopen'));
  const firstRun = useRef(false);
  useEffect(() => {
    if (loaded && !onboarded) firstRun.current = true;
    if (loaded && onboarded && firstRun.current) setOpened(true); // o primeiro arranque já teve a sua abertura
  }, [loaded, onboarded]);
  const settings = useStore((s) => s.settings);

  // tema, tipo de letra e tamanho vêm das definições
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.body.dataset.font = settings.font;
    document.body.style.setProperty('--fs', `${settings.fontSize}px`);
    document.documentElement.dataset.motion = settings.reduceMotion ? 'reduce' : 'full';
  }, [settings.theme, settings.font, settings.fontSize, settings.reduceMotion]);

  // ao voltares à janela (ex.: depois de iniciares sessão numa CLI) volta a ver quais engines estão prontas
  useEffect(() => {
    let last = 0;
    const onFocus = () => {
      const es = getState().engines;
      if (Date.now() - last < 20_000 || !es.length || es.every((e) => e.installed && e.signedIn !== false)) return;
      last = Date.now();
      void api('POST', '/api/engines/refresh').catch(() => undefined);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // o tour começa sozinho na primeira vez que o mapa aparece
  useEffect(() => {
    if (location.hash.includes('notour')) return;
    if (onboarded && !tourDone()) { const t = setTimeout(() => setTour(true), 1200); return () => clearTimeout(t); }
  }, [onboarded]);
  useEffect(() => {
    const go = () => setTour(true);
    window.addEventListener('clipy:tour', go);
    return () => window.removeEventListener('clipy:tour', go);
  }, []);

  useEffect(() => {
    const r = () => setWin({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setUi((u) => ({ palette: !u.palette })); }
      else if (mod && e.key.toLowerCase() === 'n') { e.preventDefault(); setUi({ newAgent: { teamId: null } }); }
      else if (e.key === 'Escape') {
        const u = getState().ui;
        if (u.palette) setUi({ palette: false });
        else if (u.inbox) setUi({ inbox: false });
        else if (u.newChannel) setUi({ newChannel: false });
        else if (u.newAgent) setUi({ newAgent: null });
        else if (u.channel) setUi({ channel: null });
        else if (u.view === 'settings' && !u.focus) closeSettings();
        else if (u.stage) setUi({ stage: null });
        else if (u.panel) setUi({ panel: null });
        else if (u.focus) closeFocus();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  if (isLinkedWorkspace && !loaded) return <WorkspaceConnection initial />;
  if (!loaded || (onboarded && !opened)) {
    return <div className="splash"><div className="splash-drag" /><Opening
      ready={loaded} name={profileName} still={settings.reduceMotion} onDone={() => setOpened(true)}
    /></div>;
  }
  if (!onboarded) return <><TitleBar title="Welcome" /><Onboarding /></>;

  const channel = ui.channel ? channels.find((c) => c.id === ui.channel) || null : null;
  // definições do agente abrem no sítio do chat; ferramentas vivas (browser, telemóvel…) abrem ao lado
  const P = focus && ui.panel ? PANELS[ui.panel as string] : undefined;
  const inColumn = !!(P && !LIVE_PANELS.has(ui.panel as string) && !ui.stage);
  const column = ui.newChannel ? <NewChannel />
    : ui.newAgent ? <NewAgent teamId={ui.newAgent.teamId} />
    : channel ? <ChannelColumn channel={channel} />
    : focus && inColumn && P ? <div className="col-sys" key={ui.panel} style={{ ['--c' as string]: focus.color }}><P agent={focus} /></div>
    : focus && ui.chatOpen ? <ChatColumn agent={focus} />
    : null;
  const colW = column ? (narrow ? win.w : Math.min(ui.colW, colMax())) : 0;
  const art = ui.stage ? artifacts.find((a) => a.id === ui.stage!.artifactId) : null;
  const artAgent = art ? agents.find((a) => a.id === art.agentId) : null;
  const pending = Object.values(live).reduce((n, l) => n + (l.pending || 0), 0);
  // páginas da barra lateral; o mapa só aparece na Equipa (ou com um agente aberto)
  const openProj = ui.project ? projects.find((p) => p.id === ui.project) : undefined;
  const page = !focus && !channel ? (ui.view === 'project' && !openProj ? 'today' : ui.view) : 'team';
  const title = focus ? focus.name : ui.newAgent ? 'New agent' : ui.newChannel ? 'New channel' : channel ? `#${channel.name}` : (page === 'project' ? openProj?.name || 'Project' : ({ today: 'Today', team: 'Team', routines: 'Routines', settings: 'Settings' } as const)[page]);

  // uma ferramenta viva (browser, ficheiros, telemóvel…) ocupa o lugar do agente; o chat fica
  const livePanel = !!(focus && P && !inColumn && !art && !ui.settings);
  const browserStage = livePanel && ui.panel === 'browser';
  let stage: React.ReactNode = null;
  if (art && artAgent) stage = <Stage artifact={art} agent={artAgent} />;
  else if (livePanel && P && focus) stage = <P key={ui.panel} agent={focus} />;

  return (
    <div className="app">
      <TitleBar title={title} pending={pending} />
      <div className="shell">
      <Sidebar />
      <main className="main">
        {page === 'team' && <MapView rightInset={narrow ? 0 : colW} />}
        {page === 'today' && <div className="page-scroll" style={{ paddingRight: narrow ? 0 : colW }}><Today /></div>}
        {page === 'routines' && <div className="page-scroll" style={{ paddingRight: narrow ? 0 : colW }}><RoutinesPage /></div>}
        {page === 'project' && openProj && <div className="page-scroll" style={{ paddingRight: narrow ? 0 : colW }}><ProjectPage project={openProj} /></div>}
        {page === 'settings' && <div className="page-scroll" style={{ paddingRight: narrow ? 0 : colW }}><SettingsPageView /></div>}
        {stage && <div className={`stage-slot ${livePanel ? 'live' : ''}${browserStage ? ' browser-stage' : ''}`} style={{ right: narrow ? 0 : colW, ['--c' as string]: focus?.color }}>{stage}</div>}
        {page === 'team' && !focus && !ui.newAgent && !ui.newChannel && <>{!isLinkedWorkspace && <PhoneNudge />}<MapComposer /></>}
        {column && (
          <div className="column-slot" data-tour="column" style={{ width: colW, visibility: narrow && browserStage ? 'hidden' : undefined }}>
            {!narrow && <ColResize />}
            {focus && !ui.newAgent && !ui.newChannel && !channel
              ? <div className="agent-col"><AgentTabs agent={focus} />{column}</div>
              : column}
          </div>
        )}
        {!connected && (isLinkedWorkspace ? <WorkspaceConnection /> : <div className="offline">Lost connection to Clipy — retrying…</div>)}
      </main>
      </div>
      <LookBanner />
      {ui.palette && <Palette />}
      {ui.inbox && <Inbox />}
      {tour && <Tour onEnd={() => setTour(false)} />}
    </div>
  );
}

function TitleBar({ title, pending = 0 }: { title: string; pending?: number }) {
  const ui = useStore((s) => s.ui);
  const call = useStore((s) => s.call);
  const callAgent = useStore((s) => s.agents.find((a) => a.id === s.call?.agentId));
  const clock = useCallClock(call?.since);
  const onboarded = useStore((s) => s.profile.onboarded);
  return (
    <header className={`titlebar ${isDesktop ? 'desktop' : ''} ${isMac ? 'mac' : 'win'}`}>
      <div className="tb-left">{!isMac || !isDesktop ? <span className="tb-brand"><img src="./logo-mark.svg" alt="" height={22} />clipy</span> : null}
{call && callAgent && <button className="tb-call" onClick={() => openAgent(callAgent.id)} title="Back to the call"><i />Call with {callAgent.name} · {clock}<span role="button" tabIndex={0} aria-label="Hang up" onClick={(e) => { e.stopPropagation(); endCall(); }}>Desligar</span></button>}</div>
      <div className="tb-crumb">clipy<span>—</span><b>{title}</b></div>
      {onboarded && (
        <div className="tb-right">
          {isLinkedWorkspace && <button title="Return to this computer" onClick={() => void desktop?.localWorkspace()}><Icon name="screen" size={14} /><span className="lbl">Linked workspace</span></button>}
          <ActiveWork />
          <button data-tour="search" title="Search" onClick={() => setUi({ palette: true })}><Icon name="search" size={13} stroke={2} /><span className="lbl">Search</span><kbd>{isMac ? '⌘K' : 'Ctrl K'}</kbd></button>
          <i className="tb-sep" />
          <button data-tour="bell" className={`icon bell ${ui.inbox ? 'on' : ''}`} title="Needs you" onClick={() => setUi((u) => ({ inbox: !u.inbox }))}><Icon name="bell" size={15} />{pending > 0 && <em>{pending}</em>}</button>
        </div>
      )}
    </header>
  );
}

/** No mapa, enquanto não há nenhum telemóvel emparelhado: um convite discreto que leva ao QR. */
function PhoneNudge() {
  const [none, setNone] = useState(false);
  const [gone, setGone] = useState(() => { try { return localStorage.getItem('clipy.phoneNudge') === '1'; } catch { return false; } });
  useEffect(() => {
    if (gone) return;
    let off = false;
    api<{ devices: unknown[] }>('GET', '/api/phone-access').then((r) => { if (!off) setNone(r.devices.length === 0); }).catch(() => undefined);
    return () => { off = true; };
  }, [gone]);
  if (gone || !none) return null;
  const dismiss = () => { setGone(true); try { localStorage.setItem('clipy.phoneNudge', '1'); } catch { /* sem storage */ } };
  return (
    <div className="phone-nudge" onPointerDown={(e) => e.stopPropagation()}>
      <button className="phone-nudge-main" onClick={() => openSettings('telemovel')}><Icon name="phone" size={15} /><span><b>Take your agents with you</b><em>Pair your phone with a QR</em></span></button>
      <button className="icon-btn" aria-label="Dismiss" onClick={dismiss}><Icon name="x" size={13} /></button>
    </div>
  );
}

function LookBanner() {
  const id = useStore((s) => s.ui.look);
  const art = useStore((s) => s.artifacts.find((a) => a.id === id));
  const agent = useStore((s) => s.agents.find((a) => a.id === art?.agentId));
  if (!art || !agent) return null;
  return (
    <div className="look-banner" role="alert">
      <span className="look-dot" style={{ background: agent.color }} />
      <div className="look-t"><b>{agent.name} wants you to see this</b><span>{art.note || art.title}</span></div>
      <button className="btn sm primary" onClick={() => showArtifact(art.id)}>View</button>
      <button className="icon-btn" aria-label="Dismiss" onClick={() => setUi({ look: null })}><Icon name="x" size={14} /></button>
    </div>
  );
}

function MapComposer() {
  const agents = useStore((s) => s.agents);
  const recipientId = useStore((s) => s.ui.recipient);
  const recipient = agents.find((a) => a.id === recipientId) || agents.find((a) => a.central) || agents[0];
  const [text, setText] = useState('');
  const [pick, setPick] = useState(false);
  if (!recipient) return null;
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    setUi((u) => ({ thread: { ...u.thread, [recipient.id]: null } }));
    openAgent(recipient.id);
    setUi((u) => ({ thread: { ...u.thread, [recipient.id]: null } }));
    await sendMessage(recipient.id, t);
  };
  return (
    <div className="map-composer" data-tour="composer" onPointerDown={(e) => e.stopPropagation()}>
      <button className="recipient" onClick={() => setPick((v) => !v)} style={{ color: recipient.color }}>
        <Face shape={recipient.shape} color={recipient.color} size={24} paused />{recipient.name}<Icon name="chevDown" size={12} />
      </button>
      <input value={text} placeholder={`Ask ${recipient.name} anything…`} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void send()} />
      <button className="send-btn" disabled={!text.trim()} onClick={() => void send()} aria-label="Send"><Icon name="arrowUp" size={16} stroke={2.2} /></button>
      {pick && (
        <div className="recipient-list" onMouseLeave={() => setPick(false)}>
          {agents.map((a) => (
            <button key={a.id} onClick={() => { setUi({ recipient: a.id }); setPick(false); }}><Face shape={a.shape} color={a.color} size={24} paused /><b style={{ color: a.color }}>{a.name}</b><span>{a.role}</span></button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Pega à esquerda do chat: arrasta para o fazer maior ou menor; duplo clique repõe. */
function ColResize() {
  const [drag, setDrag] = useState(false);
  return (
    <div
      className={`col-resize ${drag ? 'on' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the chat"
      onDoubleClick={() => setColW(420)}
      onPointerDown={(e) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* sem ponteiro ativo */ } setDrag(true); }}
      onPointerMove={(e) => { if (drag) setColW(window.innerWidth - e.clientX); }}
      onPointerUp={() => setDrag(false)}
      onPointerCancel={() => setDrag(false)}
    />
  );
}
