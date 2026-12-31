import type { Db, MongoClient } from 'mongodb';
import type { Identity } from '../identity/service.ts';
import { createAttempts, createEndPreviews } from './attempts.ts';
import { createLibrary } from './library.ts';
import { type Minds, standIn } from './minds.ts';
import { createMove } from './move.ts';
import { createSharing } from './sharing.ts';
import { createStart } from './start.ts';
import { createTurn } from './turn.ts';

export type PracticeParts = {
  readonly client: MongoClient;
  readonly db: Db;
  readonly identity: Pick<Identity, 'attemptKey' | 'consents' | 'countVisit' | 'proveSecret'>;
  /** The Listener and the Patient. Missing: the stand-in, until S3-04 builds the real ones. */
  readonly minds?: Minds;
  /** Feedback is asked for with the last turn. This tells the worker, so that it does not have to look. */
  readonly wake?: () => void;
};
export type Practice = ReturnType<typeof createPractice>;

/** Attempts, turns, the active device and rewind (SDD 4.2). A trainee's try is an "attempt" here, and a visit on screen. */
export function createPractice(parts: PracticeParts) {
  const start = createStart(parts);
  return {
    start: start.start,
    library: createLibrary(parts.db, start),
    attempts: createAttempts(parts.db, parts.wake),
    move: createMove(parts),
    turn: createTurn({ minds: standIn(), ...parts }),
    sharing: createSharing(parts),
    endPreviews: createEndPreviews(parts.db),
  };
}
