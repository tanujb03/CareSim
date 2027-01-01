import type { Debrief, Disagree, SelfRating } from '@caresim/contracts';
import { feedbackWords, LANGUAGES } from '@caresim/lang';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import type { z } from 'zod';
import type { AttemptDoc, DebriefDoc } from '../../data/collections.ts';
import { createGoalWords } from '../../data/goal-words.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { ApiError } from '../../http/errors.ts';
import type { AuditOfCall } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { viewerOf } from '../practice/attempts.ts';
import { maySee, mustScoreFirst } from '../practice/who-sees.ts';
import { createReadReview } from '../review/read.ts';
import { createAskAgain, firstVersion } from './ask.ts';
import { debriefOf } from './view.ts';

type Parts = { readonly client: MongoClient; readonly db: Db; readonly wake?: (() => void) | undefined };
/** Visits that were stopped or given up get no feedback (SDD 5.3). */
const FINISHED: readonly AttemptDoc['status'][] = ['completed', 'debriefed', 'reviewed'];

/** Feedback, disagreements and the path not taken (SDD 4.2). */
export function createDebrief({ client, db, wake = () => undefined }: Parts) {
  const scopes = createScopes(db);
  const [attempts, versions, debriefs] = [
    scoped(db, 'attempts'),
    scoped(db, 'scenarioVersions'),
    scoped(db, 'debriefs'),
  ];
  const goalWords = createGoalWords(db);
  const askAgain = createAskAgain(db, wake);
  const reviewOf = createReadReview(db);

  async function read(caller: Session, id: string, options: { readonly session?: ClientSession } = {}) {
    const scope = await scopes.attempt(caller, id);
    const attempt = await attempts.get(scope, id, options);
    const viewer = viewerOf(caller, attempt, scope.by);
    // An assessor sees only what a trainer has reviewed (API 6), and that comes with the evidence.
    if (viewer === 'assessor') throw new ApiError('FORBIDDEN');
    if (!FINISHED.includes(attempt.status))
      throw new ApiError('INVALID_STATE', { details: { status: attempt.status } });
    if (!maySee(viewer, 'feedback')) throw new ApiError('FORBIDDEN');
    // The evidence says that the scores come first. This way round it would show what the AI thinks.
    if (mustScoreFirst(viewer, attempt)) throw new ApiError('INVALID_STATE', { details: { status: attempt.status } });
    const doc = await debriefs.find(scope, { attemptId: id }, options);
    // They say first how it went (SDD 11.3). Not on a visit without a word, and not when an author tries a draft out.
    const mustRate =
      viewer === 'traineeAfter' && attempt.kind !== 'preview' && attempt.spokenTurns > 0 && !doc?.selfRating;
    return { scope, attempt, viewer, doc, mustRate };
  }
  type Read = Awaited<ReturnType<typeof read>>;

  async function shown(
    caller: Session,
    { scope, attempt, doc }: Pick<Read, 'scope' | 'attempt' | 'doc'>,
  ): Promise<Debrief> {
    const version = await versions.get(scopes.centre(caller), attempt.versionId);
    const language = LANGUAGES.find((one) => one === attempt.language) ?? 'en';
    const [words, wording] = await Promise.all([
      feedbackWords(language),
      goalWords(caller, [version], attempt.language),
    ]);
    const isPaused = version.status === 'suspended';
    // What a trainer has done is there once they are finished with it. Before that they may still think again.
    const review = attempt.status === 'reviewed' ? (await reviewOf(caller, scope, attempt._id)).shown : undefined;
    return debriefOf({ attempt, content: version.content, isPaused, doc, words, goalWords: wording, review });
  }

  /** One's own visit. Whoever trains somebody neither rates nor disagrees for them. */
  async function mine(caller: Session, id: string, session: ClientSession) {
    const one = await read(caller, id, { session });
    if (one.viewer !== 'traineeAfter') throw new ApiError('FORBIDDEN');
    return one;
  }

  return {
    async get(caller: Session, id: string): Promise<Debrief | { selfRatingNeeded: true }> {
      const one = await read(caller, id);
      await askAgain(one.attempt, one.doc);
      return one.mustRate ? { selfRatingNeeded: true } : shown(caller, one);
    },

    /** It counts once: after it they have read the feedback, and another one would say something else. */
    async selfRate(caller: Session, id: string, rating: z.infer<typeof SelfRating>): Promise<Debrief> {
      const one = await together(client, async (session) => {
        const found = await mine(caller, id, session);
        const { attempt, scope, doc } = found;
        const before = doc?.selfRating;
        if (before && before.answer === rating.answer && before.note === rating.note) return found;
        if (!found.mustRate) throw new ApiError('INVALID_STATE', { details: { status: attempt.status } });
        // It may come before the feedback itself is there.
        if (!doc) await debriefs.create(scope, firstVersion(id), {}, { session });
        const selfRating = { answer: rating.answer, ...(rating.note === undefined ? {} : { note: rating.note }) };
        return { scope, attempt, doc: await debriefs.note(scope, firstVersion(id)._id, { selfRating }, { session }) };
      });
      return shown(caller, one);
    },

    /** It goes to the trainer with the feedback, and changes nothing in it (INV-12). */
    async disagree(caller: Session, id: string, given: z.infer<typeof Disagree>, audit: AuditOfCall): Promise<Debrief> {
      const one = await together(client, async (session) => {
        const found = await mine(caller, id, session);
        const { attempt, scope, doc, mustRate } = found;
        const refused = () => new ApiError('INVALID_STATE', { details: { status: attempt.status } });
        if (!doc || mustRate) throw refused();
        const same = doc.disagreements.find((other) => other.id === given.id);
        if (same) {
          if (keyOf(same.about) !== keyOf(given.about) || same.note !== given.note) throw new ApiError('ID_IN_USE');
          audit.nothingChanged();
          return found;
        }
        const { points, criteria } = await shown(caller, found);
        const there = [...points.map((point) => point.id), ...criteria.map(({ criterionId }) => criterionId)];
        if (!there.includes(keyOf(given.about))) throw new ApiError('NOT_FOUND');
        // Once for each: a second one would say something else about the same thing.
        if (doc.disagreements.some(({ about }) => keyOf(about) === keyOf(given.about))) throw refused();
        const saved = await debriefs.note(
          scope,
          doc._id,
          { disagreements: [...doc.disagreements, { id: given.id, about: given.about, note: given.note }] },
          { session },
        );
        // A trainer who completes the review in this moment hears of it first.
        await attempts.note(scope, id, { reviewChange: newId() }, { session });
        // Somebody may be this visit's trainer and read the log as a manager. Before the scores it does not say what about.
        const what = attempt.scoresFirst === 'waiting' ? {} : { after: { about: given.about } };
        await audit.record({ target: { kind: 'attempt', id }, ...what }, { session });
        return { scope, attempt, doc: saved };
      });
      return shown(caller, one);
    },
  };
}
export type DebriefService = ReturnType<typeof createDebrief>;
const keyOf = (about: DebriefDoc['disagreements'][number]['about']): string =>
  'pointId' in about ? about.pointId : about.criterionId;
