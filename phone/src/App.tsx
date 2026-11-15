import { CallLayer } from './CallScreen.tsx';
import { useEffect, useMemo, useState } from 'react';
import type { Agent, Team } from '../../shared/types.ts';
import { Face } from '../../app/src/ui/Face.tsx';
import { Chat, ApprovalCard, QuestionCard } from './Chat.tsx';
import { Pair } from './Pair.tsx';
import { ScreenLive, Shown } from './Shown.tsx';
import { BackBtn, Icon, STATE_TEXT, stateOf } from './ui.tsx';
import {
  agentOf, back, forget, getState, lastOf, open, pendingOf, setTeam, unreadOf, useStore, type State,
} from './store.ts';

function greeting(name: string) {
  const h = new Date().getHours();
  const g = h < 6 ? 'Boa noite' : h < 13 ? 'Bom dia' : h < 20 ? 'Boa tarde' : 'Boa noite';
  return name ? `${g}, ${name}` : g;
}

const Badge = ({ n, className = '' }: { n: number; className?: string }) => (n > 0 ? <i className={`badge ${className}`}>{n > 99 ? '99+' : n}</i> : null);

/** Cada equipa na barra do lado: a cara do Chief, na cor da equipa. */
function teamFace(s: State, t: Team): Agent | undefined {
  return agentOf(s, t.chiefId) || s.agents.find((a) => a.teamId === t.id);
}

function Rail() {
  const s = useStore((x) => x);
  const apprN = pendingOf(s).length;
  const central = s.agents.find((a) => a.central);
  const unread = (teamId: string) => s.agents.filter((a) => a.teamId === teamId).reduce((n, a) => n + unreadOf(s, a.id), 0)
    + s.channels.filter((c) => c.memberIds.length && c.memberIds.every((m) => agentOf(s, m)?.teamId === teamId)).reduce((n, c) => n + unreadOf(s, c.id), 0);
  const items: { key: string; label: string; shape: Agent['shape']; color: string; n: number }[] = [
    { key: 'home', label: 'Clipy', shape: 'clip', color: central?.color || '#f1e7d0', n: apprN },
    ...s.teams.map((t) => ({ key: t.id, label: t.name, shape: teamFace(s, t)?.shape || 'laptop', color: t.color, n: unread(t.id) })),
  ];
  return (
    <nav className="rail" aria-label="Equipas">
      {items.map((r) => {
        const sel = s.team === r.key;
        return (
          <button key={r.key} className={`rail-i ${sel ? 'on' : ''}`} onClick={() => setTeam(r.key)} aria-label={r.label} aria-current={sel}>
            <i className="pill" style={{ height: sel ? 28 : 0 }} />
            <span className="rail-ic" style={{ background: sel ? `${r.color}33` : 'var(--c-surface-1)', borderRadius: sel ? 16 : 25 }}>
              <Face shape={r.shape} color={r.color} size={42} state="idle" paused />
            </span>
            <Badge n={r.n} className="rail-n" />
          </button>
        );
      })}
    </nav>
  );
}

function Home() {
  const s = useStore((x) => x);
  const isHome = s.team === 'home';
  const team = s.teams.find((t) => t.id === s.team);
  const pend = pendingOf(s).length;
  const newShown = s.artifacts.filter((a) => a.kind !== 'screen' && a.createdAt > (s.seen.shown || 0)).length;
  const agents = useMemo(() => {
    const list = isHome ? s.agents : s.agents.filter((a) => a.teamId === s.team);
    const rank = (a: Agent) => (stateOf(s, a.id) === 'ask' ? 0 : 1);
    return [...list].sort((a, b) => rank(a) - rank(b));
  }, [s.agents, s.team, s.live, isHome]);
  const chans = s.channels.filter((c) => (isHome ? true : c.memberIds.length > 0 && c.memberIds.every((m) => agentOf(s, m)?.teamId === s.team)));
  const roleOf = (a: Agent) => (a.central ? 'CENTRAL' : s.teams.find((t) => t.id === a.teamId)?.chiefId === a.id ? 'CHIEF' : (s.teams.find((t) => t.id === a.teamId)?.name || a.role).toUpperCase());

  return (
    <div className="nav">
      <Rail />
      <main className="panel">
        <header className="panel-h">
          <div><h1>{isHome ? 'Clipy' : team?.name}</h1><p>{isHome ? greeting(s.profile.name) : `${agents.length} ${agents.length === 1 ? 'agente' : 'agentes'}`}</p></div>
          <button className="icon-btn" onClick={() => open({ kind: 'settings' })} aria-label="Definições"><Icon d="M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M12 3v2.5 M12 18.5V21 M3 12h2.5 M18.5 12H21 M5.6 5.6l1.8 1.8 M16.6 16.6l1.8 1.8 M5.6 18.4l1.8-1.8 M16.6 7.4l1.8-1.8" size={20} /></button>
        </header>
        {isHome && (
          <button className="appr-row" onClick={() => open({ kind: 'approvals' })}>
            <b>Aprovações</b><span>{pend ? 'à tua espera' : 'tudo em dia'}</span><Badge n={pend} />
          </button>
        )}
        {isHome && (
          <button className="appr-row shown-row" onClick={() => open({ kind: 'shown' })}>
            <span className="sr-ic"><Icon d="M3.5 5h17v11h-17z M9 20h6 M12 16v4" size={17} /></span>
            <b>Mostrado</b><span>{newShown ? `${newShown} ${newShown === 1 ? 'novo' : 'novos'}` : 'ecrã e ficheiros'}</span><Badge n={newShown} className="soft" />
          </button>
        )}
        {chans.length > 0 && <div className="sect">CANAIS</div>}
        {chans.map((c, ci) => {
          const u = unreadOf(s, c.id);
          return (
            <button key={c.id} className="row" style={{ animationDelay: `${ci * 30}ms` }} onClick={() => open({ kind: 'chat', key: c.id })}>
              <span className="hash">#</span>
              <div className="row-t"><b style={{ fontWeight: u ? 650 : 500 }}>{c.name}</b><span>{lastOf(s, c.id)}</span></div>
              <Badge n={u} />
            </button>
          );
        })}
        <div className="sect">{isHome ? 'MENSAGENS DIRETAS' : 'AGENTES'}</div>
        {agents.map((a, ai) => {
          const u = unreadOf(s, a.id);
          const st = stateOf(s, a.id);
          return (
            <button key={a.id} className="row" style={{ animationDelay: `${ai * 30}ms` }} onClick={() => open({ kind: 'chat', key: a.id })}>
              <span className="row-face"><Face shape={a.shape} color={a.color} size={44} state={st} chief={s.teams.find((t) => t.id === a.teamId)?.chiefId === a.id} /></span>
              <div className="row-t">
                <div className="row-n"><b style={{ fontWeight: u ? 700 : 600 }}>{a.name}</b><em style={{ color: a.color }}>{roleOf(a)}</em></div>
                <span style={{ color: u ? 'var(--c-text-soft)' : undefined }}>{st === 'work' || st === 'talk' ? <i className="live">{s.live[a.id]?.label || STATE_TEXT[st]}</i> : isHome || u ? lastOf(s, a.id) : a.tagline || STATE_TEXT[st]}</span>
              </div>
              <Badge n={u} />
            </button>
          );
        })}
        {!agents.length && (s.status === 'online' ? <p className="empty">Ainda não há agentes. Cria-os no computador.</p> : (
          <div className="skel" aria-label="A carregar" role="status">{[0, 1, 2, 3].map((i) => <div key={i} style={{ animationDelay: `${i * 0.12}s` }}><i /><span><b /><u /></span></div>)}</div>
        ))}
      </main>
    </div>
  );
}

function Approvals() {
  const s = useStore((x) => x);
  const list = pendingOf(s);
  return (
    <div className="screen">
      <header className="bar"><BackBtn /><b>Aprovações</b></header>
      <div className="scroll pad">
        {!list.length && <p className="empty">Ninguém está à tua espera.</p>}
        {list.map((p) => {
          const a = agentOf(s, p.agentId);
          if (!a) return null;
          const where = s.threads.find((t) => t.id === p.threadId)?.title || '';
          return (
            <div key={p.item.id} className="card appr-card">
              <div className="appr-who"><Face shape={a.shape} color={a.color} size={34} state="ask" /><b>{a.name}</b><span>{where}</span></div>
              {p.item.kind === 'approval' ? <ApprovalCard threadId={p.threadId} item={p.item} bare /> : <QuestionCard threadId={p.threadId} item={p.item} bare />}
              <button className="link" onClick={() => open({ kind: 'chat', key: a.id })}>Abrir conversa</button>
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
    <div className="screen">
      <header className="bar"><BackBtn /><b>Definições</b></header>
      <div className="scroll pad">
        <div className="card set-card">
          <Face shape="clip" color="#e6e8eb" size={56} state={s.status === 'online' ? 'happy' : 'sleep'} />
          <div><b>{s.computer ? `Computador de ${s.computer}` : 'O teu computador'}</b><span className={`conn ${s.status}`}>{s.status === 'online' ? 'ligado' : s.status === 'connecting' ? 'a ligar…' : 'sem ligação, a tentar outra vez'}</span></div>
        </div>
        <div className="sect nopad">ESTE TELEMÓVEL</div>
        <p className="note">O Clipy fala com o teu computador por esta ligação. Os agentes continuam a trabalhar mesmo com o telemóvel bloqueado; abre a app para ver o que fizeram e aprovar.</p>
        <p className="note">Para a teres no ecrã principal: no menu do navegador escolhe <b>Adicionar ao ecrã principal</b> (no iPhone: Partilhar → Adicionar ao ecrã principal).</p>
        {!sure
          ? <button className="btn danger" onClick={() => setSure(true)}>Esquecer este computador</button>
          : <div className="confirm"><p>Vais ter de emparelhar outra vez com um código novo.</p><div><button className="btn" onClick={() => setSure(false)}>Cancelar</button><button className="btn danger" onClick={forget}>Esquecer</button></div></div>}
        <p className="note dim">Clipy · {s.agents.length} agentes · v0.5</p>
      </div>
    </div>
  );
}

function Banner() {
  const status = useStore((x) => x.status);
  if (status === 'online' || status === 'pairing') return null;
  return <div className="banner" role="status">{status === 'connecting' ? 'A ligar ao computador…' : 'Sem ligação ao computador. A tentar outra vez…'}</div>;
}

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
            <CallLayer />
          </>
        )}
      </div>
    </div>
  );
}
