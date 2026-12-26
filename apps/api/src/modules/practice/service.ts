import type { Db, MongoClient } from 'mongodb';
import type { Identity } from '../identity/service.ts';
import { createAttempts } from './attempts.ts';
import { createStart } from './start.ts';

export type PracticeParts = {
  readonly client: MongoClient;
  readonly db: Db;
  readonly identity: Pick<Identity, 'attemptKey' | 'consents'>;
};
export type Practice = ReturnType<typeof createPractice>;

/** Attempts, turns, the active device and rewind (SDD 4.2). A trainee's try is an "attempt" here, and a visit on screen. */
export const createPractice = (parts: PracticeParts) => ({
  start: createStart(parts),
  attempts: createAttempts(parts.db),
});
