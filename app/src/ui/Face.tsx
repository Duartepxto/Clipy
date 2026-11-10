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
  className?: string;
}

interface Handle { set(p: Record<string, unknown>): void; destroy(): void }

/** Personagem de partículas (motor da marca, `brand/mascot`). */
export function Face({ shape, state = 'idle', color, size, chief, assemble, paused, className }: FaceProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const h = useRef<Handle | null>(null);
  useEffect(() => {
    h.current = mountAgent(ref.current, { shape, state, color, size, chief, assemble, paused }) as Handle;
    return () => h.current?.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { h.current?.set({ shape, state, color, size, chief: !!chief, paused: !!paused }); }, [shape, state, color, size, chief, paused]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
