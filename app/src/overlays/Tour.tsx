// Tour guiado: o Clipy voa até cada parte da app, olha para ela e explica.
import { useEffect, useLayoutEffect, useState } from 'react';
import { Face } from '../ui/Face.tsx';
import { closeFocus, getState, openAgent, setUi, useStore } from '../store.ts';

interface Step {
  target: string | null;     // seletor CSS (data-tour); null = centro do ecrã
  title: string;
  text: string;
  before?: () => void;       // prepara o ecrã para este passo
  pad?: number;
}

const KEY = 'clipy.tour.v1';
export const tourDone = () => { try { return localStorage.getItem(KEY) === 'done'; } catch { return false; } };
const markDone = () => { try { localStorage.setItem(KEY, 'done'); } catch { /* sem storage */ } };

function steps(name: string): Step[] {
  const firstChief = () => getState().agents.find((a) => getState().teams.some((t) => t.chiefId === a.id));
  return [
    { target: '[data-tour="central"]', title: 'This is me', text: 'I sit in the middle of your team. Ask me for new agents, ask what’s going on, or give me work and I’ll hand it to the right one.', pad: 18, before: closeFocus },
    { target: '[data-tour="team"]', title: 'Your team', text: 'Each agent is Claude Code, Codex or OpenCode running on your computer. The crown marks a team’s Chief; faces show who’s working and who needs you.', pad: 14 },
    { target: '[data-tour="composer"]', title: 'Ask here', text: 'Write what you want and pick who. Not sure who? Ask me.', pad: 8 },
    { target: '[data-tour="column"]', title: 'Inside an agent', text: 'The chat shows every step and asks you right here when it needs a yes. Around the agent: its profile, engine, apps, routines and memory.', pad: 0, before: () => { const c = firstChief(); if (c) openAgent(c.id); } },
    { target: '[data-tour="bell"]', title: 'When they need you', text: 'Questions and approvals gather here, and you get a notification. Ctrl/⌘ K finds anything.', before: closeFocus, pad: 8 },
    { target: null, title: 'All set, ' + (name || 'friend') + '!', text: 'Try: “build me a team to launch a website”. This tour lives in Settings → About.' },
  ];
}

interface Box { x: number; y: number; w: number; h: number }

export function Tour({ onEnd }: { onEnd: () => void }) {
  const name = useStore((s) => s.profile.name);
  const list = steps(name);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  // passos sem alvo: o guia senta-se em cima do Clipy do mapa, para nunca haver dois clips
  const [home, setHome] = useState<{ x: number; y: number } | null>(null);
  const [vw, setVw] = useState({ w: window.innerWidth, h: window.innerHeight });
  const step = list[i];

  useEffect(() => { step.before?.(); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  // procura o alvo (pode aparecer depois de uma animação) e segue-o
  useLayoutEffect(() => {
    let raf = 0;
    const start = performance.now();
    const find = () => {
      setVw({ w: window.innerWidth, h: window.innerHeight });
      if (!step.target) {
        setBox(null);
        const c = document.querySelector('[data-tour="central"]')?.getBoundingClientRect();
        setHome(c && c.width ? { x: c.left + c.width / 2, y: c.top + c.height / 2 } : null);
        if (performance.now() - start < 1600) raf = requestAnimationFrame(find);
        return;
      }
      const el = document.querySelector(step.target);
      if (el) {
        const r = el.getBoundingClientRect();
        const p = step.pad ?? 10;
        setBox({ x: r.left - p, y: r.top - p, w: r.width + p * 2, h: r.height + p * 2 });
      }
      if (performance.now() - start < 1600) raf = requestAnimationFrame(find);
    };
    raf = requestAnimationFrame(find);
    return () => cancelAnimationFrame(raf);
  }, [i, step.target, step.pad]);

  const finish = () => { markDone(); onEnd(); };
  const next = () => (i < list.length - 1 ? setI(i + 1) : finish());
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); finish(); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') next();
      else if (e.key === 'ArrowLeft' && i > 0) setI(i - 1);
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  });

  // onde o Clipy se põe: ao lado do alvo, do lado com mais espaço
  const G = 120; // tamanho do Clipy
  const card = 300;
  let gx = vw.w / 2 - G / 2, gy = vw.h / 2 - G - 40, side: 'left' | 'right' | 'below' = 'below';
  if (!box && home) {
    side = 'right';
    gx = home.x - G / 2; gy = home.y - G / 2;
  } else if (box) {
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const roomRight = vw.w - (box.x + box.w), roomLeft = box.x;
    if (roomRight > G + card + 30) { side = 'right'; gx = box.x + box.w + 18; gy = Math.min(vw.h - G - 160, Math.max(50, cy - G / 2)); }
    else if (roomLeft > G + card + 30) { side = 'left'; gx = box.x - G - 18; gy = Math.min(vw.h - G - 160, Math.max(50, cy - G / 2)); }
    else { side = 'below'; gx = Math.min(vw.w - G - card - 30, Math.max(20, cx - G / 2)); gy = Math.max(50, box.y - G - 10); }
  }
  const gaze = box
    ? { x: Math.max(-1, Math.min(1, (box.x + box.w / 2 - (gx + G / 2)) / 160)), y: Math.max(-1, Math.min(1, (box.y + box.h / 2 - (gy + G / 2)) / 160)) }
    : { x: 0, y: 0.3 };
  const cardX = side === 'left' ? gx - card - 6 : gx + G + 6;
  const cardY = gy + 10;

  return (
    <div className="tour" role="dialog" aria-label="Clipy tour">
      {box
        ? <div className="tour-hole" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />
        : <div className="tour-dim" />}
      <div className="tour-guide" style={{ left: gx, top: gy }}>
        <Face shape="clip" color="#e6e8eb" size={G} state={i === list.length - 1 ? 'happy' : 'talk'} gaze={gaze} />
      </div>
      <div className="tour-card" key={i} style={{ left: Math.max(16, Math.min(vw.w - card - 16, cardX)), top: Math.min(vw.h - 200, cardY), width: card }}>
        <div className="tour-k">{i + 1} / {list.length}</div>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <div className="tour-actions">
          {i < list.length - 1 && <button className="btn ghost sm" onClick={finish}>Skip</button>}
          <span className="grow" />
          {i > 0 && <button className="btn sm" onClick={() => setI(i - 1)}>Back</button>}
          <button className="btn primary sm" onClick={next}>{i === list.length - 1 ? 'Let’s go' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}

export function startTour() {
  setUi({ settings: false, palette: false, inbox: false });
  window.dispatchEvent(new Event('clipy:tour'));
}
