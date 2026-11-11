import { useEffect, useRef } from 'react';
import type { FaceState, Shape } from '../../../shared/types.ts';
import { mountAgent } from '../../../brand/mascot/clipy-particles.js';

export interface FaceProps {
  shape: Shape;
  state?: FaceState;
  color: string;
  size: number;
  chief?: boolean;
  assemble?: boolean;
  paused?: boolean;
  /** para onde o clipe olha (-1..1) */
  gaze?: { x: number; y: number } | null;
  className?: string;
  /** id do agente: reage quando lhe chega alguma coisa no mapa */
  id?: string;
}

interface Handle { set(p: Record<string, unknown>): void; destroy(): void }

/** Personagem de partículas (motor da marca, `brand/mascot`). */
export function Face({ shape, state = 'idle', color, size, chief, assemble, paused, gaze, className, id }: FaceProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const h = useRef<Handle | null>(null);
  useEffect(() => {
    h.current = mountAgent(ref.current, { shape, state, color, size, chief, assemble, paused, gaze }) as Handle;
    return () => h.current?.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!id) return;
    const k = (e: Event) => { if ((e as CustomEvent).detail === id) h.current?.set({ kick: performance.now() }); };
    window.addEventListener('clipy:kick', k);
    return () => window.removeEventListener('clipy:kick', k);
  }, [id]);
  useEffect(() => { h.current?.set({ shape, state, color, size, chief: !!chief, paused: !!paused, gaze: gaze || null }); }, [shape, state, color, size, chief, paused, gaze?.x, gaze?.y]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
