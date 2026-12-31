import type { ListQueue, QueueItem } from '@caresim/contracts';
import type { Db, Filter } from 'mongodb';
import type { z } from 'zod';
import type { AttemptDoc } from '../../data/collections.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { attemptsThatAre } from '../../data/time.ts';
import type { Session } from '../../http/session.ts';
import { titleIn } from '../practice/view.ts';
import { createJudgedGoals, createPeople } from './read.ts';
import { type Flag, flagsOf, isWaitingForScores, openedBy, revOf, scoresDiffer, stepsOf } from './steps.ts';

/** "Safety, then disagreements, then uncertainty, then oldest" (SDD 11.4). */
const FIRST: readonly Flag[] = ['safety', 'disagreement', 'uncertain'];
const rankOf = (flags: readonly Flag[]): number => {
  const first = FIRST.findIndex((flag) => flags.includes(flag));
  return first === -1 ? FIRST.length : first;
};
/** What waits comes first, then a visit whose trainee has said something after the review, then the rest of the reviewed. */
const [ANSWERED, REVIEWED] = [FIRST.length + 1, FIRST.length + 2];

type Place = { readonly rank: number; readonly time: number; readonly id: string };
const inOrder = (a: Place, b: Place): number =>
  a.rank - b.rank || a.time - b.time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** The place itself, and not only the ID: the visit that stood there may be reviewed before the next page is asked for. */
const cursorOf = ({ rank, time, id }: Place): string => [rank, time, id].join('_');
function placeOf(cursor: string): Place {
  const [rank = '', time = '', id = ''] = cursor.split('_');
  return { rank: Number(rank), time: Number(time), id };
}

/** The visits that wait for a trainer, and those that are done. */
export function createReviewQueue(db: Db) {
  const scopes = createScopes(db);
  const [attempts, debriefs, reviews] = [scoped(db, 'attempts'), scoped(db, 'debriefs'), scoped(db, 'reviews')];
  const memberships = scoped(db, 'memberships');
  const people = createPeople(db);
  const judgedGoals = createJudgedGoals(db);

  return async function queue(caller: Session, asked: z.infer<typeof ListQueue>) {
    const { show, batchId, assignmentId, traineeId, only, limit, cursor } = asked;
    const scope = await scopes.reviewable(caller);
    // Somebody whom this centre does not know has no visits here, like somebody who has none.
    const trainee = traineeId && (await memberships.find(scopes.centre(caller), { _id: traineeId }));
    if (traineeId && !trainee) return { items: [] };
    const reviewed = attemptsThatAre('reviewed');
    const ask: Filter<AttemptDoc> = {
      $and: [
        { ...(batchId ? { batchId } : {}), ...(assignmentId ? { assignmentId } : {}) },
        ...(trainee ? [{ traineeId: trainee.userId }] : []),
        ...(show === 'waiting' ? [{ $nor: [reviewed] }] : show === 'reviewed' ? [reviewed] : []),
      ],
    };
    const visits = await attempts.list(scope, ask);
    const about = { attemptId: { $in: visits.map(({ _id }) => _id) } };
    const feedback = await debriefs.some(scope, about, ['attemptId', 'byRules', 'byAi', 'disagreements']);
    const docs = new Map(feedback.map((doc) => [doc.attemptId, doc]));
    const steps = Map.groupBy(await reviews.list(scope, about), ({ attemptId }) => attemptId);

    const goalsOf = await judgedGoals(caller, visits);
    const all = visits.map((visit) => {
      const doc = docs.get(visit._id);
      const flags = flagsOf(visit, doc, goalsOf(visit));
      const its = stepsOf(steps.get(visit._id) ?? []);
      const { complete } = its;
      const place = { id: visit._id, rank: rankOf(flags), time: visit.lastTurnAt.getTime() };
      const rev = revOf(visit, doc, its);
      if (visit.status !== 'reviewed') {
        const opened = openedBy(caller.userId, its, rev)?.toISOString();
        const isOther = !isWaitingForScores(visit) && scoresDiffer(doc, its);
        const more = { ...(opened ? { opened } : {}), ...(isOther ? { scoresDiffer: true as const } : {}) };
        return { visit, flags, place, more };
      }
      const isAnswered = complete !== undefined && rev > complete.did.read;
      // The newest first: that is the one somebody looks for.
      const time = -(complete?.createdAt ?? visit.lastTurnAt).getTime();
      return { visit, flags, place: { ...place, time, rank: isAnswered ? ANSWERED : REVIEWED }, more: {} };
    });
    const from = cursor === undefined ? undefined : placeOf(cursor);
    const following = all
      .filter(({ flags, place }) => (!only || flags.includes(only)) && (!from || inOrder(place, from) > 0))
      .toSorted((a, b) => inOrder(a.place, b.place));
    const page = following.slice(0, limit);
    const refOf = await people(
      caller,
      page.map(({ visit }) => visit.traineeId),
    );
    const last = page.at(-1);
    return {
      items: page.map(
        ({ visit, flags, more }): QueueItem => ({
          ...{ attemptId: visit._id, trainee: refOf(visit.traineeId, visit._id), flags },
          ...{ scenario: titleIn(visit.title, visit.language), scoresFirst: visit.scoresFirst === 'waiting' },
          waitingSince: visit.lastTurnAt.toISOString(),
          ...more,
        }),
      ),
      ...(following.length > limit && last ? { next: cursorOf(last.place) } : {}),
    };
  };
}
