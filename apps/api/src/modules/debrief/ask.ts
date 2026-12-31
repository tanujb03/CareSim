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

/** What is missing is asked for again: of a visit from before there was feedback, or one that has failed. */
export function createAskAgain(db: Db, wake: () => void) {
  const asked = createAskForDebrief(db);
  return async function askAgain(attempt: AttemptDoc, doc: DebriefDoc | undefined): Promise<void> {
    // Nothing is added to a review that is complete, and a visit that stopped or was given up gets none (SDD 5.3).
    if (doc?.byAi || (attempt.status !== 'completed' && attempt.status !== 'debriefed')) return;
    if (!doc?.byRules) await asked.byRules(attempt);
    else if (attempt.guestVisit !== undefined) await asked.byAi(attempt);
    await asked.anew(doc?.byRules ? BY_AI : BY_RULES, attempt._id);
    wake();
  };
}
