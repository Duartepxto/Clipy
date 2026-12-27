// O que se vê enquanto um agente trabalha: como entregar a próxima mensagem e o que ficou
// a correr em segundo plano.
import { useEffect, useState } from 'react';
import type { Agent } from '../../../shared/types.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { api, useStore } from '../store.ts';

export type How = 'now' | 'aside' | 'queue';
const HOW: Record<How, { label: string; icon: IconName; hint: string }> = {
  now: { label: 'Tell it now', icon: 'arrowUp', hint: 'It reads this at its next step, without stopping' },
  aside: { label: 'Ask on the side', icon: 'chat', hint: 'A read-only copy answers now; the work goes on' },
  queue: { label: 'When it’s done', icon: 'clock', hint: 'Waits for its turn' },
};
/** O que a engine deste agente sabe fazer a meio de um turno. */
export const waysFor = (agent: Agent): How[] => (agent.engine === 'claude' ? ['now', 'aside', 'queue'] : agent.engine === 'codex' ? ['now', 'queue'] : ['queue']);

export function SendHow({ agent, how, onPick }: { agent: Agent; how: How; onPick: (h: How) => void }) {
  const ways = waysFor(agent);
  if (ways.length < 2) return null;
  return (
    <div className="send-how" role="radiogroup" aria-label="How to send while it works" style={{ ['--n' as string]: ways.length, ['--i' as string]: ways.indexOf(how) }}>
      <i className="sh-thumb" aria-hidden="true" />
      {ways.map((w) => (
        <button key={w} type="button" role="radio" aria-checked={w === how} className={w === how ? 'on' : ''} title={HOW[w].hint} onClick={() => onPick(w)}>
          <Icon name={HOW[w].icon} size={13} />{HOW[w].label}
        </button>
      ))}
    </div>
  );
}

const ago = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`; };

export function BackgroundBar({ agent, threadId, running }: { agent: Agent; threadId: string | null; running: boolean }) {
  const all = useStore((s) => s.live[agent.id]?.background);
  const tasks = (all || []).filter((b) => b.threadId === threadId);
  const [, tick] = useState(0);
  const [stopping, setStopping] = useState(false);
  useEffect(() => {
    if (!tasks.length) { setStopping(false); return; }
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [tasks.length]);
  if (!tasks.length || running) return null;
  const first = tasks[0];
  return (
    <div className="bg-bar" role="status">
      <span className="bg-orbit" aria-hidden="true"><i /></span>
      <span className="bg-text"><b>{tasks.length > 1 ? `${tasks.length} things running` : first.title}</b><em>in the background · {ago(Date.now() - first.startedAt)}</em></span>
      <button className="btn sm ghost" disabled={stopping} onClick={() => { setStopping(true); void api('POST', `/api/threads/${threadId}/background/stop`).catch(() => setStopping(false)); }}>{stopping ? 'Stopping…' : 'Stop'}</button>
    </div>
  );
}
