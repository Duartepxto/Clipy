// A abertura do Clipy: o clipe de partículas (pequeno) forma-se e por baixo diz
// "Olá, <nome>" mudando de língua, como a introdução da Apple; depois conta o
// que está a fazer ("a iniciar os servidores…") e abre. Sem botões.
import { useEffect, useState } from 'react';
import { IntroCanvas } from '../ui/IntroCanvas.tsx';

const HELLO = ['Olá', 'Hello', 'Hola', 'Bonjour', 'こんにちは', 'Ciao', '안녕하세요', 'Olá'];
const STEPS = ['A abrir o Clipy', 'A iniciar os servidores', 'A acordar os agentes', 'A abrir o mapa'];
const WORD_MS = 560;

interface Props {
  name?: string;
  /** mostra também as linhas de "a iniciar os servidores…" */
  steps?: boolean;
  /** tempo mínimo até abrir (ms) */
  minMs?: number;
  /** o servidor já respondeu */
  ready?: boolean;
  still?: boolean;
  onDone: () => void;
  /** chamado quando começa o último passo (ex.: para criar a equipa a meio da animação) */
  onLastStep?: () => void;
}

export function Opening({ name, steps = true, minMs = 8200, ready = true, still = false, onDone, onLastStep }: Props) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const t0 = performance.now();
    const id = setInterval(() => setT(performance.now() - t0), 80);
    return () => clearInterval(id);
  }, []);

  const helloEnd = HELLO.length * WORD_MS;
  const inHello = t < helloEnd;
  const word = HELLO[Math.min(HELLO.length - 1, Math.floor(t / WORD_MS))];
  const stepMs = Math.max(900, (minMs - helloEnd) / STEPS.length);
  const stepIdx = clamp(Math.floor((t - helloEnd) / stepMs), 0, STEPS.length - 1);
  const done = t >= minMs && ready;

  useEffect(() => { if (steps && stepIdx === STEPS.length - 1 && !inHello) onLastStep?.(); }, [stepIdx, inHello, steps]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (done) onDone(); }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  const first = name?.trim().split(/\s+/)[0];
  const progress = steps ? clamp((t - helloEnd * 0.5) / (minMs - helloEnd * 0.5), 0, 1) : clamp(t / minMs, 0, 1);

  return (
    <div className="opening">
      <IntroCanvas frac={0.3} cy={0.4} still={still} />
      <div className="opening-text">
        {inHello || !steps ? (
          <div key={word + Math.floor(t / WORD_MS)} className="greet" style={{ animationDuration: `${WORD_MS + 120}ms` }}>{word}{first ? `, ${first}` : ''}</div>
        ) : (
          <>
            <div className="greet still">Olá{first ? `, ${first}` : ''}</div>
            <div key={stepIdx} className="step"><span className="spin" />{STEPS[stepIdx]}…</div>
          </>
        )}
        <div className="opening-bar"><i style={{ transform: `scaleX(${progress})` }} /></div>
      </div>
    </div>
  );
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
