// Tour guiado: o Clipy voa até cada parte da app, olha para ela e explica.
import { useEffect, useLayoutEffect, useState } from 'react';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { IntroCanvas } from '../ui/IntroCanvas.tsx';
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
    { target: null, title: `Olá${name ? `, ${name}` : ''}!`, text: 'Eu sou o Clipy. Vou mostrar-te a casa — leva menos de um minuto.', before: closeFocus },
    { target: '[data-tour="central"]', title: 'Este sou eu', text: 'Fico no centro. Pede-me equipas e agentes novos, pergunta-me o que se passa, ou dá-me trabalho e eu encaminho.', pad: 18 },
    { target: '[data-tour="team"]', title: 'As tuas equipas', text: 'Os agentes juntam-se em equipas. O da coroa é o Chief: recebe pedidos e passa-os ao colega certo.', pad: 14 },
    { target: '[data-tour="agent"]', title: 'Agentes a sério', text: 'Cada um é o Claude Code ou o OpenCode a correr no teu PC. A cara diz o que estão a fazer: a trabalhar, à espera, a precisar de ti (fica âmbar).', pad: 16 },
    { target: '[data-tour="composer"]', title: 'Pede aqui', text: 'Escreve o que queres e escolhe a quem. Se não souberes a quem, pede-me a mim.', pad: 8 },
    {
      target: '[data-tour="ring"]', title: 'Dentro de um agente', text: 'Clicar num agente leva-te até ele. À volta estão os sistemas dele: à esquerda quem é (ficha, engine, memória, skills, voz, uso), à direita o que faz (computador, browser, apps, aprovações, rotinas). Quando usa um, vês os dados a chegar pela linha.',
      before: () => { const c = firstChief(); if (c) openAgent(c.id); }, pad: 4,
    },
    { target: '[data-tour="column"]', title: 'O chat', text: 'Vês cada passo do trabalho, aprovas o que é preciso aqui mesmo, e quando ele fizer algo para veres, aparece um cartão “quer mostrar-te”.', pad: 0 },
    { target: '[data-tour="bell"]', title: 'Quando precisam de ti', text: 'Pedidos de aprovação e coisas para veres juntam-se aqui. Também recebes uma notificação.', before: closeFocus, pad: 8 },
    { target: '[data-tour="search"]', title: 'Encontra tudo', text: 'Ctrl/⌘ K procura agentes, conversas e tudo o que te mostraram.', pad: 6 },
    { target: null, title: 'Pronto!', text: 'Experimenta pedir-me: “cria-me uma equipa para lançar um site”. Podes rever este tour nas Definições.' },
  ];
}

interface Box { x: number; y: number; w: number; h: number }

export function Tour({ onEnd }: { onEnd: () => void }) {
  const name = useStore((s) => s.profile.name);
  const list = steps(name);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [vw, setVw] = useState({ w: window.innerWidth, h: window.innerHeight });
  const step = list[i];

  useEffect(() => { step.before?.(); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  // procura o alvo (pode aparecer depois de uma animação) e segue-o
  useLayoutEffect(() => {
    let raf = 0;
    const start = performance.now();
    const find = () => {
      setVw({ w: window.innerWidth, h: window.innerHeight });
      if (!step.target) { setBox(null); return; }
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
  if (box) {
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
    <div className="tour" role="dialog" aria-label="Tour do Clipy">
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
          {i < list.length - 1 && <button className="btn ghost sm" onClick={finish}>Saltar</button>}
          <span className="grow" />
          {i > 0 && <button className="btn sm" onClick={() => setI(i - 1)}>Voltar</button>}
          <button className="btn primary sm" onClick={next}>{i === list.length - 1 ? 'Começar' : 'Seguinte'}</button>
        </div>
      </div>
    </div>
  );
}

/** Introdução no primeiro arranque: as partículas juntam-se e formam o Clipy. Sem texto. */
export function Intro({ onDone }: { onDone: () => void }) {
  const [formed, setFormed] = useState(false);
  const still = useStore((s) => s.settings.reduceMotion) || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') onDone(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onDone]);
  return (
    <div className="intro" onClick={() => (formed || still) && onDone()}>
      <IntroCanvas mode="full" still={still} onFormed={() => setFormed(true)} />
      <button className={`intro-go ${formed || still ? 'on' : ''}`} aria-label="Continuar" onClick={(e) => { e.stopPropagation(); onDone(); }}>
        <Icon name="chevron" size={22} stroke={2} />
      </button>
    </div>
  );
}

export function startTour() {
  setUi({ settings: false, palette: false, inbox: false });
  window.dispatchEvent(new Event('clipy:tour'));
}
