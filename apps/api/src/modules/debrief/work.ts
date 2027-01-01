import type { Ai } from '@caresim/ai';
import type { Db } from 'mongodb';
import { createGoalWords } from '../../data/goal-words.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { attemptsThatAre } from '../../data/time.ts';
import { ApiError } from '../../http/errors.ts';
import type { JobKinds, JobWork } from '../platform/jobs.ts';
import { createNeutral } from '../practice/said.ts';
import { BY_AI, BY_RULES, createAskForDebrief, firstVersion } from './ask.ts';
import { judgeVisit, MOST_CALLS } from './judge.ts';
import { pathInThread } from './path.ts';
import { pickByRules } from './pick.ts';

const nothingToSave = async (): Promise<void> => {};

/**
 * The work behind the feedback (SDD 11.1). First what the rules say, which needs no AI and is there at once. Then, as a
 * job of its own, what only an AI can add: if none answers, the first part stands and says that more is on the way.
 */
export function debriefWork({ db, ai }: { readonly db: Db; readonly ai: Ai }): JobKinds {
  const scopes = createScopes(db);
  const [attempts, versions] = [scoped(db, 'attempts'), scoped(db, 'scenarioVersions')];
  const [turns, debriefs] = [scoped(db, 'turns'), scoped(db, 'debriefs')];
  const asked = createAskForDebrief(db);
  const goalWords = createGoalWords(db);
  const neutralIn = createNeutral(db);

  /** The visit that a job is about. Nothing if its owner has deleted it meanwhile. */
  async function visitOf({ payload, by }: Parameters<JobWork>[0]) {
    if (!by) throw new Error('Feedback is made for somebody');
    const id = String(payload.attemptId);
    const scope = await scopes.attempt(by, id).catch((error) => {
      if (error instanceof ApiError && error.code === 'NOT_FOUND') return undefined;
      throw error;
    });
    if (!scope) return undefined;
    const attempt = await attempts.get(scope, id);
    const [version, said, doc] = await Promise.all([
      versions.get(scopes.centre(by), attempt.versionId),
      turns.list(scope, { attemptId: id }),
      debriefs.find(scope, { attemptId: id }),
    ]);
    return { by, id, scope, attempt, version, doc, turns: said.toSorted((a, b) => a.n - b.n) };
  }

  const byRules: JobWork = async (job) => {
    const visit = await visitOf(job);
    if (!visit || visit.doc?.byRules) return nothingToSave;
    const { id, scope, attempt, turns: said } = visit;
    const { content } = visit.version;
    const part = pickByRules({ content, attempt, turns: said, path: await pathInThread(content, said) });
    return async (session) => {
      // Deleted while we worked: nothing of it may come back.
      if (!(await attempts.find(scope, { _id: id }, { session }))) return;
      const { doc } = await debriefs.create(scope, firstVersion(id), {}, { session });
      await debriefs.noteIf(scope, doc._id, { byRules: { $exists: false } }, { byRules: part }, { session });
      // Most guests never look at the feedback, and the free calls of a day are few. Theirs is asked for when they do.
      if (attempt.guestVisit === undefined) await asked.byAi(attempt, { session });
    };
  };

  const byAi: JobWork = async (job) => {
    const visit = await visitOf(job);
    const found = visit?.doc?.byRules;
    // Nothing is added to a review that is complete.
    if (!visit || !found || visit.doc?.byAi || visit.attempt.status === 'reviewed') return nothingToSave;
    const { by, id, scope, attempt, version, turns: said } = visit;
    const { content } = version;
    const about = {
      ...{ content, attempt, turns: said, byRules: found },
      goalWords: await goalWords(by, [version]),
      neutral: await neutralIn(by, attempt, content),
    };
    // The limit holds for all tries together (INV-18).
    const budget = { left: MOST_CALLS - (job.tries > 1 ? (visit.doc?.aiCalls ?? 0) : 0) };
    const spent = (aiCalls: number) =>
      debriefs.noteIf(scope, firstVersion(id)._id, { byAi: { $exists: false } }, { aiCalls });
    // All of them count until we know better: the server may stop in the middle.
    await spent(MOST_CALLS);
    const part = await judgeVisit(ai, about, budget).catch(async (error) => {
      await spent(MOST_CALLS - budget.left);
      throw error;
    });
    return async (session) => {
      // "Feedback is ready" (SDD 5.3). Without this part the visit stays "completed". If the visit is gone, or a trainer
      // was faster and has marked it as reviewed, this part comes too late.
      const isInTime = await attempts.noteIf(
        scope,
        id,
        attemptsThatAre('completed'),
        { status: 'debriefed' },
        { session },
      );
      if (!isInTime) return;
      await debriefs.noteIf(scope, firstVersion(id)._id, { byAi: { $exists: false } }, { byAi: part }, { session });
    };
  };

  return { [BY_RULES]: byRules, [BY_AI]: byAi };
}
