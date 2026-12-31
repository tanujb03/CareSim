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
import { viewerOf } from '../practice/attempts.ts';
import { maySee } from '../practice/who-sees.ts';
import { BY_AI, BY_RULES, createAskForDebrief, firstVersion } from './ask.ts';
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
  const asked = createAskForDebrief(db);

  async function read(caller: Session, id: string, options: { readonly session?: ClientSession } = {}) {
    const scope = await scopes.attempt(caller, id);
    const attempt = await attempts.get(scope, id, options);
    const viewer = viewerOf(caller, attempt, scope.by);
    // An assessor sees only what a trainer has reviewed (API 6), and that comes with the evidence.
    if (viewer === 'assessor') throw new ApiError('FORBIDDEN');
    if (!FINISHED.includes(attempt.status))
      throw new ApiError('INVALID_STATE', { details: { status: attempt.status } });
    if (!maySee(viewer, 'feedback')) throw new ApiError('FORBIDDEN');
    const doc = await debriefs.find(scope, { attemptId: id }, options);
    // They say first how it went (SDD 11.3). Not on a visit without a word, and not when an author tries a draft out.
    const mustRate =
      viewer === 'traineeAfter' && attempt.kind !== 'preview' && attempt.spokenTurns > 0 && !doc?.selfRating;
    return { scope, attempt, viewer, doc, mustRate };
  }
  type Read = Awaited<ReturnType<typeof read>>;

  async function shown(caller: Session, { attempt, doc }: Pick<Read, 'attempt' | 'doc'>): Promise<Debrief> {
    const version = await versions.get(scopes.centre(caller), attempt.versionId);
    const language = LANGUAGES.find((one) => one === attempt.language) ?? 'en';
    const [words, wording] = await Promise.all([
      feedbackWords(language),
      goalWords(caller, [version], attempt.language),
    ]);
    const isPaused = version.status === 'suspended';
    return debriefOf({ attempt, content: version.content, isPaused, doc, words, goalWords: wording });
  }

  /** What is missing is asked for again: of a visit from before there was feedback, or one that has failed. */
  async function askAgain({ attempt, doc }: Read): Promise<void> {
    if (doc?.byAi) return;
    if (!doc?.byRules) await asked.byRules(attempt);
    await asked.anew(doc?.byRules ? BY_AI : BY_RULES, attempt._id);
    wake();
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
      await askAgain(one);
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
        return { attempt, doc: await debriefs.note(scope, firstVersion(id)._id, { selfRating }, { session }) };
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
        await audit.record({ target: { kind: 'attempt', id }, after: { about: given.about } }, { session });
        return { attempt, doc: saved };
      });
      return shown(caller, one);
    },
  };
}
export type DebriefService = ReturnType<typeof createDebrief>;
const keyOf = (about: DebriefDoc['disagreements'][number]['about']): string =>
  'pointId' in about ? about.pointId : about.criterionId;
