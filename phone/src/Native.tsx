// O que a app Android sabe fazer a mais: avisos com a app fechada e a notificação do ecrã bloqueado.
import { useEffect, useState } from 'react';
import { Face } from '../../app/src/ui/Face.tsx';
import { useStore } from './store.ts';

export interface NativeState { alerts: boolean; battery: boolean }
const read = () => (window as unknown as { clipyNative?: NativeState }).clipyNative || null;
/** versão da casca Android (0 no browser) que já sabe mostrar avisos */
export const nativeAlerts = Number(/ClipyAndroid\/(\d+\.\d+)/.exec(navigator.userAgent)?.[1] || 0) >= 0.5;
export const askNative = (query: string) => { location.href = `clipy://alerts?${query}`; };

export function useNative(): NativeState | null {
  const [now, setNow] = useState(read);
  useEffect(() => {
    const f = () => setNow(read());
    window.addEventListener('clipy:native', f);
    return () => window.removeEventListener('clipy:native', f);
  }, []);
  return now;
}

/** Como fica no ecrã bloqueado: com a tua equipa verdadeira. */
export function LockPreview({ on }: { on: boolean }) {
  const agents = useStore((s) => s.agents);
  const live = useStore((s) => s.live);
  const busy = agents.filter((a) => live[a.id]?.runningThreads.length);
  const crew = (busy.length ? busy : agents.filter((a) => !a.central)).slice(0, 3);
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 10_000); return () => clearInterval(t); }, []);
  const n = crew.length || 1;
  return (
    <div className={`lock ${on ? 'on' : ''}`} aria-hidden="true">
      <b className="lock-time">{clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</b>
      <div className="lock-note">
        <span className="lock-tile"><Face shape="clip" color="#e6e8eb" state="work" size={58} /></span>
        <span className="lock-t"><b>{n === 1 ? `${crew[0]?.name || 'Clipy'} is working` : `${n} agents working`}</b><em>{crew.map((a) => a.name).join(', ') || 'Clipy'}</em></span>
        <span className="lock-crew">{crew.map((a, i) => <i key={a.id} style={{ background: a.color, animationDelay: `${i * 0.18}s` }} />)}</span>
      </div>
    </div>
  );
}

const LATER = 'clipy.phone.alertsLater';
/** No início, uma vez: convida a ligar os avisos na app Android. */
export function AlertsInvite() {
  const now = useNative();
  const [later, setLater] = useState(() => { try { return !!localStorage.getItem(LATER); } catch { return true; } });
  if (!nativeAlerts || !now || now.alerts || later) return null;
  return (
    <section className="h-card invite">
      <LockPreview on />
      <b>See them work from your lock screen</b>
      <p>Clipy shows who is busy and tells you when someone needs an answer, even with the app closed.</p>
      <div className="invite-a"><button className="btn" onClick={() => { try { localStorage.setItem(LATER, '1'); } catch { /* sem armazenamento */ } setLater(true); }}>Not now</button><button className="btn primary" onClick={() => askNative('on=1')}>Turn on</button></div>
    </section>
  );
}
