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
    { target: null, title: 'Let me show you around', text: 'It takes less than a minute.', before: closeFocus },
    { target: '[data-tour="central"]', title: 'This is me', text: 'I sit in the middle. Ask me for teams and new agents, ask what’s going on, or give me work and I’ll route it.', pad: 18 },
    { target: '[data-tour="team"]', title: 'Your teams', text: 'Agents work in teams. The one with the crown is the Chief: it takes requests and hands them to the right teammate.', pad: 14 },
    { target: '[data-tour="agent"]', title: 'Real agents', text: 'Each one is Claude Code, OpenCode or Codex running on your computer. Their face shows what they’re doing: working, waiting, or needing you (it turns amber).', pad: 16 },
    { target: '[data-tour="composer"]', title: 'Ask here', text: 'Write what you want and pick who. If you’re not sure who, ask me.', pad: 8 },
    {
      target: '[data-tour="ring"]', title: 'The ring', text: 'Around each agent are its systems: profile, engine, computer, apps, approvals, routines, memory and activity. Spin it with the mouse wheel, by dragging or with the arrow keys; whatever sits on the right opens. The empty slot closes everything. When the agent uses a system, a streak of light runs down the line.',
      before: () => { const c = firstChief(); if (c) openAgent(c.id); }, pad: 4,
    },
    { target: '[data-tour="tools"]', title: 'Tools', text: 'Computer screen, files, text editor, commands, browser and an Android phone: everything the agent uses, right next to the chat.', pad: 6 },
    { target: '[data-tour="column"]', title: 'The chat', text: 'You see every step of the work, approve what’s needed right here, and when the agent makes something for you to see, a “wants to show you” card appears.', pad: 0 },
    { target: '[data-tour="bell"]', title: 'When they need you', text: 'Approval requests and things to look at gather here. You get a notification too.', before: closeFocus, pad: 8 },
    { target: '[data-tour="search"]', title: 'Find anything', text: 'Ctrl/⌘ K searches agents, conversations and everything you’ve been shown.', pad: 6 },
    { target: null, title: 'All set!', text: 'Try asking me: “build me a team to launch a website”. You can take this tour again from Settings.' },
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
