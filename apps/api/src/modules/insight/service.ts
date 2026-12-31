import type { BatchInsight } from '@caresim/contracts';
import type { Language } from '@caresim/lang';
import type { Db } from 'mongodb';
import type { z } from 'zod';
import type { AttemptDoc } from '../../data/collections.ts';
import { createGoalWords } from '../../data/goal-words.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { Session } from '../../http/session.ts';
import { type Progress, progressOf } from '../assignments/progress.ts';
import { ownSettings } from '../assignments/settle.ts';
import { firstResults, isWaitingForScores, lastChanges, type Result, stepsOf } from '../review/steps.ts';

/** "share" is left out for groups under this (API 3): otherwise it would be about single people. */
const SMALLEST_GROUP = 5;
/** Whether somebody has shown a goal. The other results say that nobody could tell. */
const TELLS: Partial<Record<Result, 'shown' | 'missed'>> = {
  ...{ shown: 'shown', partly_shown: 'shown' },
  ...{ not_shown: 'missed', not_observed: 'missed' },
};
const NAME = { not_started: 'notStarted', open: 'open', done: 'done', late: 'late', reviewed: 'reviewed' } as const;
type Goal = { missed: { aiOnly: number; reviewed: number }; judgedByTrainer: number };

/** Numbers about people and visits (SDD 4.2). What an AI said and what a trainer has confirmed are never one number. */
export function createInsight({ db }: { readonly db: Db }) {
  const scopes = createScopes(db);
  const [batches, assignments, attempts] = [scoped(db, 'batches'), scoped(db, 'assignments'), scoped(db, 'attempts')];
  const [debriefs, reviews, versions] = [scoped(db, 'debriefs'), scoped(db, 'reviews'), scoped(db, 'scenarioVersions')];
  const goalWords = createGoalWords(db);

  return {
    /** Of those who are in the batch today, and of what was set for them. Free practice is their own. */
    async batch(caller: Session, id: string, language: Language): Promise<z.infer<typeof BatchInsight>> {
      const visits = await scopes.setForBatch(caller, id);
      const scope = await scopes.batch(caller);
      const batch = await batches.get(scope, id);
      const members = batch.memberIds;
      const set = await assignments.list(scope, { batchId: id, status: { $ne: 'draft' } });
      const tried = await attempts.list(scope, { batchId: id, kind: 'assigned', traineeId: { $in: members } });
      const triedBy = Map.groupBy(tried, ({ assignmentId, traineeId }) => `${assignmentId} ${traineeId}`);

      const completion = { notStarted: 0, open: 0, done: 0, late: 0, reviewed: 0 };
      for (const one of set) {
        for (const userId of members.filter((userId) => one.recipients?.includes(userId) ?? true)) {
          const where: Progress = progressOf(triedBy.get(`${one._id} ${userId}`) ?? [], ownSettings(one, userId).due);
          completion[NAME[where]]++;
        }
      }

      const results = await resultsIn(visits, members);
      const goals = new Map<string, Goal>();
      for (const ofPerson of results.values()) {
        for (const [goal, { tells, isReviewed }] of ofPerson) {
          const all = goals.get(goal) ?? { missed: { aiOnly: 0, reviewed: 0 }, judgedByTrainer: 0 };
          if (isReviewed) all.judgedByTrainer++;
          if (tells === 'missed') all.missed[isReviewed ? 'reviewed' : 'aiOnly']++;
          goals.set(goal, all);
        }
      }
      const played = [...new Set(tried.map(({ versionId }) => versionId))];
      const words = await goalWords(
        caller,
        await versions.list(scopes.centre(caller), { _id: { $in: played } }),
        language,
      );
      return {
        ...{ batch: { id: batch._id, name: batch.name }, people: members.length, completion },
        missed: [...goals]
          .filter(([goal, { missed }]) => missed.aiOnly + missed.reviewed > 0 && words.has(goal))
          .toSorted(([, a], [, b]) => b.missed.reviewed + b.missed.aiOnly - (a.missed.reviewed + a.missed.aiOnly))
          .map(([criterionId, { missed, judgedByTrainer }]) => ({
            ...{ criterionId, text: words.get(criterionId) ?? '', ...missed },
            ...(judgedByTrainer < SMALLEST_GROUP ? {} : { share: missed.reviewed / judgedByTrainer }),
          })),
      };
    },
  };

  /** For each person and goal, the latest visit that says something about it. */
  async function resultsIn(scope: Awaited<ReturnType<typeof scopes.setForBatch>>, members: readonly string[]) {
    const finished = (await attempts.list(scope, { traineeId: { $in: [...members] } }))
      // What the AI thinks of it is not told yet, and here it would be, in a small group.
      .filter((visit) => !isWaitingForScores(visit))
      .toSorted((a, b) => a.lastTurnAt.getTime() - b.lastTurnAt.getTime());
    const about = { attemptId: { $in: finished.map(({ _id }) => _id) } };
    const feedback = await debriefs.some(scope, about, ['attemptId', 'byRules', 'byAi', 'disagreements']);
    const docs = new Map(feedback.map((doc) => [doc.attemptId, doc]));
    const steps = Map.groupBy(await reviews.list(scope, about), ({ attemptId }) => attemptId);
    const people = new Map<string, Map<string, { tells: 'shown' | 'missed'; isReviewed: boolean }>>();
    for (const visit of finished) {
      const ofPerson = people.get(visit.traineeId) ?? new Map();
      people.set(visit.traineeId, ofPerson);
      for (const [goal, result] of resultsOf(visit)) {
        const tells = TELLS[result];
        if (tells) ofPerson.set(goal, { tells, isReviewed: visit.status === 'reviewed' });
      }
    }
    return people;

    function resultsOf({ _id, status }: AttemptDoc): ReadonlyMap<string, Result> {
      const first = firstResults(docs.get(_id));
      // What a trainer is still working on is not confirmed yet.
      if (status !== 'reviewed') return first;
      const changed = [...lastChanges(stepsOf(steps.get(_id) ?? []))];
      return new Map([...first, ...changed.map(([goal, { result }]) => [goal, result] as const)]);
    }
  }
}
export type InsightService = ReturnType<typeof createInsight>;
