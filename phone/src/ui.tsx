import type { FaceState } from '../../shared/types.ts';
import { goBack, type State } from './store.ts';

export const Icon = ({ d, size = 22 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
export const BackBtn = ({ label = 'Back' }: { label?: string }) => <button className="back" onClick={goBack} aria-label={label}><Icon d="M15 5l-7 7 7 7" size={24} /></button>;

export const STATE_TEXT: Record<FaceState, string> = { idle: 'free', work: 'working', talk: 'replying', ask: 'needs you', sleep: 'asleep', happy: 'done', stalled: 'stopped' };
export const stateOf = (s: State, id: string): FaceState => s.live[id]?.state || 'idle';
