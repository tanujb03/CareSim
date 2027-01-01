import type { z } from 'zod';
import type { FullAttempt } from './shapes/practice.ts';

type Attempt = z.infer<typeof FullAttempt>;

/** A safety stop never costs the trainee anything, and nothing counts before its first saved turn (SDD 5.3). */
export const counts = ({ status, spokenTurns }: Pick<Attempt, 'status' | 'spokenTurns'>): boolean =>
  status !== 'stopped' && spokenTurns > 0;

/** Only on an independent visit are the tries counted (SDD 5.4). The page asks this before somebody gives up. */
export const usesTry = (attempt: Pick<Attempt, 'kind' | 'mode' | 'status' | 'spokenTurns'>): boolean =>
  attempt.kind === 'assigned' && attempt.mode === 'independent' && counts(attempt);
