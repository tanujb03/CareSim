import type { ClientSession, Db } from 'mongodb';
import type { AttemptDoc, DebriefDoc } from '../../data/collections.ts';
import type { Session } from '../../http/session.ts';
import { createQueue } from '../platform/jobs.ts';

export const BY_RULES = 'debrief.rules';
export const BY_AI = 'debrief.ai';
const jobId = (kind: string, attemptId: string) => `${kind}:${attemptId}`;
/** Version 1. Whoever makes it first, it is the same one. */
export const firstVersion = (attemptId: string) => ({
  ...{ _id: `${attemptId}:1`, attemptId, version: 1, disagreements: [] as DebriefDoc['disagreements'] },
});

/**
 * Asks for the feedback on a visit that has just finished, in the same transaction, so that none is forgotten. The work
 * is done for the trainee, whoever asks: it reaches what is theirs, and no more.
 */
export function createAskForDebrief(db: Db) {
  const queue = createQueue(db);
  type Visit = Pick<AttemptDoc, '_id' | 'traineeId' | 'centreId' | 'guestVisit' | 'spokenTurns'>;
  const by = ({ traineeId, centreId, guestVisit }: Visit): Session => ({
    ...{ userId: traineeId, centreId, roles: ['trainee'] },
    ...(guestVisit === undefined ? {} : { guestVisit }),
  });
  const ask = (kind: string) => async (visit: Visit, more?: { readonly session: ClientSession }) => {
    // Nobody has said a word, so there is nothing to look at, and no AI to ask.
    if (visit.spokenTurns === 0) return;
    await queue.add({ _id: jobId(kind, visit._id), kind, payload: { attemptId: visit._id }, by: by(visit) }, more);
  };
  return {
    byRules: ask(BY_RULES),
    byAi: ask(BY_AI),
    /** After five failed tries it rests, until somebody opens the feedback again (at most once an hour). */
    anew: (kind: string, attemptId: string) => queue.tryAnew(jobId(kind, attemptId)),
  };
}
