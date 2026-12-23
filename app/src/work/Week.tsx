// A semana das rotinas: cada dia é um fio, cada rotina uma conta nesse fio, à hora a que corre.
import { useEffect, useMemo, useState } from 'react';
import type { Agent, Routine } from '../../../shared/types.ts';
import { openAgent, openSettings, useStore } from '../store.ts';
import { Icon } from '../ui/Icon.tsx';

const FROM = 7, TO = 22, GAP = 52;
type Ev = { r: Routine; a: Agent; at: Date; y: number };

export function WeekPage() {
  const routines = useStore((s) => s.routines);
  const agents = useStore((s) => s.agents);
  const [off, setOff] = useState(0);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t); }, []);
  const [h, setH] = useState(560);
  const days = useMemo(() => {
    const m = new Date(now); m.setHours(0, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7) + off * 7);
    return Array.from({ length: 7 }, (_, i) => { const d = new Date(m); d.setDate(d.getDate() + i); return d; });
  }, [now.toDateString(), off]); // eslint-disable-line react-hooks/exhaustive-deps
  const yOf = (d: Date) => ((Math.min(TO, Math.max(FROM, d.getHours() + d.getMinutes() / 60)) - FROM) / (TO - FROM)) * h;
  const events = (day: Date): Ev[] => {
    const out: Ev[] = [];
    for (const r of routines) {
      const a = agents.find((x) => x.id === r.agentId);
      if (!a || !r.enabled) continue;
      const at = new Date(day);
      if (r.schedule.kind === 'daily') {
        if (r.schedule.days?.length && !r.schedule.days.includes(day.getDay())) continue;
        const [hh, mm] = r.schedule.time.split(':').map(Number);
        at.setHours(hh, mm, 0, 0);
      } else if (r.schedule.kind === 'once') { at.setTime(r.schedule.at); if (at.toDateString() !== day.toDateString()) continue; } else continue;
      out.push({ r, a, at, y: yOf(at) });
    }
    out.sort((x, z) => +x.at - +z.at);
    // horas seguidas não se escrevem umas por cima das outras
    out.forEach((e, i) => { if (i && e.y < out[i - 1].y + GAP) e.y = out[i - 1].y + GAP; });
    return out;
  };
  const always = routines.filter((r) => r.enabled && r.schedule.kind === 'interval');
  const label = `${days[0].toLocaleDateString('en-GB', days[0].getMonth() === days[6].getMonth() ? { day: 'numeric' } : { day: 'numeric', month: 'long' })} – ${days[6].toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
  return (
    <div className="vp week">
      <header className="vp-h">
        <h1>{label}</h1>
        <span className="grow" />
        {off !== 0 && <button className="btn sm ghost" onClick={() => setOff(0)}>This week</button>}
        <button className="icon-btn" aria-label="Previous week" onClick={() => setOff((v) => v - 1)}><Icon name="back" size={15} /></button>
        <button className="icon-btn" aria-label="Next week" onClick={() => setOff((v) => v + 1)}><Icon name="chevron" size={15} /></button>
        <button className="btn sm" onClick={() => openSettings('rotinas')}><Icon name="plus" size={13} />New routine</button>
      </header>
      {always.length > 0 && <div className="wk-always"><span>All day</span>{always.map((r) => { const a = agents.find((x) => x.id === r.agentId); return a && <button key={r.id} onClick={() => openAgent(a.id, 'routines')} style={{ ['--c' as string]: a.color }}><i /><b>{r.title}</b>{a.name}, every {r.schedule.kind === 'interval' ? r.schedule.minutes : 0} min</button>; })}</div>}
      <div className="wk">
        <div className="wk-hours" ref={(el) => { if (el && Math.abs(el.clientHeight - h) > 2) setH(el.clientHeight); }}>{[8, 11, 14, 17, 20].map((x) => <time key={x} style={{ top: ((x - FROM) / (TO - FROM)) * h }}>{String(x).padStart(2, '0')}:00</time>)}</div>
        {days.map((d) => {
          const today = d.toDateString() === now.toDateString();
          return (
            <section key={+d} className={`wk-d ${today ? 'today' : ''} ${+d < +now && !today ? 'past' : ''}`}>
              <h2>{d.toLocaleDateString('en-GB', { weekday: 'short' })}<b>{d.getDate()}</b></h2>
              <div className="wk-line">
                {today && <span className="wk-now" style={{ top: yOf(now) }} />}
                {events(d).map((e, i) => (
                  <button key={e.r.id} className={`wk-e ${+e.at < +now ? 'ran' : ''}`} style={{ top: e.y, ['--c' as string]: e.a.color, animationDelay: `${i * 50}ms` }} onClick={() => openAgent(e.a.id, 'routines')}>
                    <i /><span><time>{e.at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time> <em>{e.a.name}</em><b>{e.r.title}</b></span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      {!routines.length && <p className="lane-0">No routines yet. Ask any agent to do something every morning, or start one here.</p>}
    </div>
  );
}
