import { counts, dayInIndia } from '@caresim/contracts';
import type { AttemptDoc } from '../../data/collections.ts';

export type Progress = 'not_started' | 'open' | 'done' | 'late' | 'reviewed';
type Tried = Pick<AttemptDoc, '_id' | 'status' | 'spokenTurns' | 'lastTurnAt'>;

const FINISHED: readonly AttemptDoc['status'][] = ['completed', 'debriefed', 'reviewed'];

/**
 * Where one person is with a visit that was set. "late": finished, with the last answer after their last day. That is accepted, and marked.
 * One finished in time is enough not to be late. Whoever gave up, and has nothing else, still has it before them.
 */
export function progressOf(attempts: readonly Tried[], due: string): Progress {
  const finished = attempts.filter((one) => counts(one) && FINISHED.includes(one.status));
  if (finished.some(({ status }) => status === 'reviewed')) return 'reviewed';
  if (finished.some(({ lastTurnAt }) => dayInIndia(lastTurnAt) <= due)) return 'done';
  if (finished.length > 0) return 'late';
  return attempts.some(({ status }) => status === 'active' || status === 'paused') ? 'open' : 'not_started';
}
