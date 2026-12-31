import type {
  AddComment,
  CompleteGroup,
  CompleteReview,
  Evidence,
  GiveScores,
  OverrideResult,
} from '@caresim/contracts';
import { feedbackWords, LANGUAGES, type Language, loadMessages, type Messages, READY_LANGUAGES } from '@caresim/lang';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import type { z } from 'zod';
import { now } from '../../clock.ts';
import type { AttemptDoc, DebriefDoc, ReviewStep } from '../../data/collections.ts';
import { createGoalWords } from '../../data/goal-words.ts';
import { createMessages } from '../../data/messages.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes, type Scope } from '../../data/scope.ts';
import { attemptsThatAre } from '../../data/time.ts';
import { ApiError, wrongField } from '../../http/errors.ts';
import type { AuditOfCall } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { ownSettings } from '../assignments/settle.ts';
import { createAskAgain } from '../debrief/ask.ts';
import { isOpen, viewerOf } from '../practice/attempts.ts';
import { tellsUntold } from '../practice/untold.ts';
import { evidenceOf } from './evidence.ts';
import { createReviewQueue } from './queue.ts';
import { createJudgedGoals, createPeople, createReadReview } from './read.ts';
import { firstResults, flagsOf, isWaitingForScores, lastChanges, revOf, type Steps, stepsOf } from './steps.ts';

type Parts = { readonly client: MongoClient; readonly db: Db; readonly wake?: (() => void) | undefined };
type Why = keyof Messages['notMarked'];
const WAITS: readonly AttemptDoc['status'][] = ['completed', 'debriefed'];
const SHOWN: readonly string[] = ['shown', 'partly_shown'];
const target = (id: string) => ({ kind: 'attempt', id });
const inOrder = (ids: readonly { criterionId: string; result: string }[]): string =>
  ids
    .map(({ criterionId, result }) => `${criterionId} ${result}`)
    .toSorted()
    .join();

/**
 * What a trainer does with a finished visit (SDD 11.4). Each thing they do is a step of its own that is only ever added
 * (INV-12), and it also writes on the visit. So of two at the same moment one is run again, and then sees the other.
 */
export function createReview({ client, db, wake = () => undefined }: Parts) {
  const scopes = createScopes(db);
  const [attempts, versions, turns] = [scoped(db, 'attempts'), scoped(db, 'scenarioVersions'), scoped(db, 'turns')];
  const [debriefs, reviews, signals] = [scoped(db, 'debriefs'), scoped(db, 'reviews'), scoped(db, 'signals')];
  const [assignments, photos] = [scoped(db, 'assignments'), scoped(db, 'photos')];
  const goalWords = createGoalWords(db);
  const reviewOf = createReadReview(db);
  const askAgain = createAskAgain(db, wake);
  const messages = createMessages(db);
  const people = createPeople(db);
  const judgedGoals = createJudgedGoals(db);

  /** One visit that is over, for somebody who may review or assess it. One's own is not among them. */
  async function read(caller: Session, id: string, options: { readonly session?: ClientSession } = {}) {
    const scope = await scopes.attempt(caller, id);
    const attempt = await attempts.get(scope, id, options);
    const viewer = viewerOf(caller, attempt, scope.by);
    // While it goes on, nobody but the trainee knows more than that it does (INV-07).
    if ((viewer !== 'trainer' && viewer !== 'assessor') || isOpen(attempt)) throw new ApiError('NOT_FOUND');
    const doc = await debriefs.find(scope, { attemptId: id }, options);
    return { scope, attempt, viewer, doc };
  }

  /** "The second of 3 tries", and how often they had practised it before. */
  async function triesOf(caller: Session, attempt: AttemptDoc) {
    const { assignmentId, traineeId, status, spokenTurns } = attempt;
    if (status === 'stopped' || spokenTurns === 0) return {};
    const freeTries = await scopes.freeTriesBefore(caller, attempt);
    if (assignmentId === undefined) return { freeTries };
    const batch = await scopes.batch(caller);
    const counted = { kind: 'assigned' as const, assignmentId, traineeId, spokenTurns: { $gt: 0 } };
    const earlier = { $and: [counted, { startedAt: { $lt: attempt.startedAt } }], $nor: [attemptsThatAre('stopped')] };
    const [before, assignment] = await Promise.all([
      attempts.count(batch, earlier),
      assignments.find(batch, { _id: assignmentId }),
    ]);
    const { limit } = assignment ? ownSettings(assignment, traineeId) : {};
    return { freeTries, nth: before + 1, ...(limit === undefined ? {} : { tries: limit }) };
  }

  async function shown(caller: Session, id: string): Promise<Evidence> {
    const { scope, attempt, viewer, doc } = await read(caller, id);
    const version = await versions.get(scopes.centre(caller), attempt.versionId);
    const language = LANGUAGES.find((one) => one === attempt.language) ?? 'en';
    const [{ steps, shown: review }, said, noticed, words, wording, tries] = await Promise.all([
      reviewOf(caller, scope, id),
      turns.list(scope, { attemptId: id }),
      signals.count(scope, { attemptId: id }),
      feedbackWords(language),
      goalWords(caller, [version], attempt.language),
      viewer === 'trainer' ? triesOf(caller, attempt) : {},
    ]);
    const { scores, overrides, comments, complete } = steps;
    const steppers = [...overrides, ...comments, ...(scores ? [scores] : []), ...(complete ? [complete] : [])];
    const refOf = await people(caller, [attempt.traineeId, ...steppers.map(({ by }) => by)]);
    return evidenceOf({
      ...{ viewer, attempt, version, turns: said, doc, steps, review, refOf, signalCount: noticed, words, tries },
      goalWords: wording,
    });
  }

  /** A visit that this trainer can still decide about, with all that has been done so far. */
  async function readForChange(caller: Session, id: string, session: ClientSession) {
    const { scope, attempt, viewer, doc } = await read(caller, id, { session });
    if (viewer !== 'trainer') throw new ApiError('NOT_FOUND');
    const steps = stepsOf(await reviews.list(scope, { attemptId: id }, { session }));
    return { scope, attempt, doc, steps };
  }
  type Open = Omit<Awaited<ReturnType<typeof readForChange>>, 'scope'> & { readonly scope: Scope<'attempt'> };
  const refused = ({ status }: AttemptDoc) => new ApiError('INVALID_STATE', { details: { status } });
  function mustWait({ attempt }: Open): void {
    if (!WAITS.includes(attempt.status) || attempt.spokenTurns === 0) throw refused(attempt);
  }

  /** "One wins and the other is told", and by whom, if a trainer was faster. */
  async function mustHaveRead(caller: Session, { attempt, doc, steps }: Open, rev: number): Promise<void> {
    const current = revOf(attempt, doc, steps);
    if (rev === current) return;
    const last = [...steps.overrides, ...(steps.scores ? [steps.scores] : [])]
      .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .at(-1);
    const isOther = last !== undefined && last.by !== caller.userId;
    const by = isOther ? { by: (await people(caller, [last.by]))(last.by, last._id) } : {};
    throw new ApiError('EDIT_CONFLICT', {
      details: { rev: current, ...by, ...(isOther ? { at: last.createdAt.toISOString() } : {}) },
    });
  }

  /** The trainee reads it (INV-01). `field`: where it stands in the request. */
  async function mustTellNoSecret(caller: Session, { attempt }: Open, field: string, text: string): Promise<void> {
    const { content } = await versions.get(scopes.centre(caller), attempt.versionId);
    if (tellsUntold(content, attempt.state.facts, text)) throw wrongField(field, 'tells_secret');
  }

  /** Adds one step, and writes on the visit too, so that two steps never pass each other. */
  async function add(
    caller: Session,
    { scope, attempt }: Pick<Open, 'scope' | 'attempt'>,
    _id: string,
    did: ReviewStep,
    session: ClientSession,
  ): Promise<void> {
    const given = { _id, attemptId: attempt._id, by: caller.userId, did };
    await reviews.create(scope, given, { createdAt: now() }, { session });
    await attempts.note(scope, attempt._id, { reviewChange: newId() }, { session });
  }

  const goalsOf = async (caller: Session, { versionId }: AttemptDoc): Promise<string[]> =>
    (await versions.get(scopes.centre(caller), versionId)).content.criteria.map(({ id }) => id);

  /** One step in one transaction, and then the evidence as it is now. `null`: the same request came before. */
  async function change(
    caller: Session,
    id: string,
    audit: AuditOfCall,
    work: (
      open: Open,
      session: ClientSession,
    ) => Promise<{ before?: Record<string, string>; after?: Record<string, string | number> } | null>,
  ): Promise<Evidence> {
    await together(client, async (session) => {
      const what = await work(await readForChange(caller, id, session), session);
      if (what === null) audit.nothingChanged();
      else await audit.record({ target: target(id), ...what }, { session });
    });
    return shown(caller, id);
  }

  /** The end of a review, for one visit or for one of a group. */
  async function finish(caller: Session, open: Open, strengths: string[], session: ClientSession): Promise<void> {
    const { scope, attempt, doc, steps } = open;
    const read = revOf(attempt, doc, steps);
    await add(caller, open, `${attempt._id}:complete`, { kind: 'complete', strengths, read }, session);
    await attempts.note(scope, attempt._id, { status: 'reviewed', updatedAt: now() }, { session });
    // "Kept until reviewed" (SDD 16.3).
    await photos.erase(scope, { attemptId: attempt._id }, { session });
    const trainer = (await people(caller, [caller.userId]))(caller.userId, '').name;
    const message = { kind: 'visit_reviewed', values: { trainer }, about: titleOf(attempt) } as const;
    await messages.send(caller, [attempt.traineeId], { ...message, link: `/visit/${attempt._id}/after` }, { session });
  }

  /** Why a visit may not be marked with the others (INV-13). The first reason that fits. */
  function whyNot(
    caller: Session,
    { attempt, doc, steps }: Pick<Open, 'attempt' | 'doc' | 'steps'>,
    goals: readonly string[],
  ): Why | undefined {
    if (attempt.status === 'reviewed') return 'reviewed';
    const [flag] = flagsOf(attempt, doc, goals);
    if (flag) return flag;
    if (isWaitingForScores(attempt)) return 'scoresFirst';
    if (scoresDiffer(doc, steps)) return 'scoresDiffer';
    const rev = revOf(attempt, doc, steps);
    const isOpened = steps.opened.some(({ by, did }) => by === caller.userId && did.read === rev);
    return isOpened ? undefined : 'notOpened';
  }

  return {
    queue: createReviewQueue(db),

    /** Opening it is a step too: only what somebody has opened can be marked together with others. */
    async get(caller: Session, id: string, audit: AuditOfCall): Promise<Evidence> {
      const { scope, attempt, viewer, doc } = await read(caller, id);
      await askAgain(attempt, doc);
      const evidence = await shown(caller, id);
      if (viewer === 'trainer' && WAITS.includes(attempt.status)) {
        const { rev } = evidence;
        const key = [id, 'opened', caller.userId, rev, caller.guestVisit ?? ''].filter((part) => part !== '').join(':');
        const given = { _id: key, attemptId: id, by: caller.userId, did: { kind: 'opened' as const, read: rev } };
        await reviews.create(scope, given, { createdAt: now() });
      }
      await audit.record({ target: target(id) });
      return evidence;
    },

    /** Before they see what the AI thinks. Once, by one trainer, and for every goal. */
    scores: (caller: Session, id: string, { results }: z.infer<typeof GiveScores>, audit: AuditOfCall) =>
      change(caller, id, audit, async (open, session) => {
        const { attempt, steps } = open;
        if (steps.scores?.by === caller.userId && inOrder(steps.scores.did.results) === inOrder(results)) return null;
        mustWait(open);
        if (!isWaitingForScores(attempt)) throw refused(attempt);
        const goals = await goalsOf(caller, attempt);
        const given = results.map(({ criterionId }) => criterionId);
        const strange = given.findIndex((goal, i) => !goals.includes(goal) || given.indexOf(goal) < i);
        if (strange !== -1) throw wrongField(`results.${strange}.criterionId`, 'not_a_goal');
        if (given.length < goals.length) throw wrongField('results', 'incomplete');
        await add(caller, open, `${id}:scores`, { kind: 'scores', results }, session);
        await attempts.note(open.scope, id, { scoresFirst: 'given' }, { session });
        return { after: { scored: results.length } };
      }),

    /** A new result beside the first one, which stays (INV-12). */
    override: (caller: Session, id: string, asked: z.infer<typeof OverrideResult>, audit: AuditOfCall) =>
      change(caller, id, audit, async (open, session) => {
        const { rev, criterionId, result, reason } = asked;
        const { scope, attempt, doc, steps } = open;
        const evidence = [...new Set(asked.evidence)].toSorted((a, b) => a - b);
        const same = steps.overrides.find(({ _id }) => _id === asked.id);
        if (same) {
          const { did, by } = same;
          const before = [by, did.criterionId, did.result, did.reason, ...did.evidence];
          const again = [caller.userId, criterionId, result, reason, ...evidence];
          if (JSON.stringify(before) !== JSON.stringify(again)) throw new ApiError('ID_IN_USE');
          return null;
        }
        mustWait(open);
        if (isWaitingForScores(attempt)) throw new ApiError('SCORES_FIRST');
        if (!(await goalsOf(caller, attempt)).includes(criterionId)) throw wrongField('criterionId', 'not_a_goal');
        const there = (await turns.list(scope, { attemptId: id }, { session })).map(({ n }) => n);
        const strange = evidence.find((n) => !there.includes(n));
        if (strange !== undefined) throw wrongField('evidence', 'no_such_turn');
        await mustHaveRead(caller, open, rev);
        await mustTellNoSecret(caller, open, 'reason', reason);
        const first = firstResults(doc).get(criterionId);
        const before = lastChanges(steps).get(criterionId)?.result ?? first;
        const no = steps.overrides.length + 1;
        const did = { no, criterionId, result, reason, evidence, ...(first === undefined ? {} : { first }) };
        await add(caller, open, asked.id, { kind: 'override', ...did }, session);
        return { ...(before ? { before: { result: before } } : {}), after: { criterionId, result } };
      }),

    comment: (caller: Session, id: string, { id: _id, text, turn }: z.infer<typeof AddComment>, audit: AuditOfCall) =>
      change(caller, id, audit, async (open, session) => {
        const { scope, steps } = open;
        const same = steps.comments.find((one) => one._id === _id);
        if (same) {
          if (same.by !== caller.userId || same.did.text !== text || same.did.turn !== turn)
            throw new ApiError('ID_IN_USE');
          return null;
        }
        mustWait(open);
        if (turn !== undefined && !(await turns.find(scope, { attemptId: id, n: turn }, { session })))
          throw wrongField('turn', 'no_such_turn');
        await mustTellNoSecret(caller, open, 'text', text);
        await add(caller, open, _id, { kind: 'comment', text, ...(turn === undefined ? {} : { turn }) }, session);
        return {};
      }),

    /** The review is over, and the trainee hears of it. Nothing is added any more. */
    complete: (caller: Session, id: string, asked: z.infer<typeof CompleteReview>, audit: AuditOfCall) =>
      change(caller, id, audit, async (open, session) => {
        const { attempt, doc, steps } = open;
        const strengths = [...new Set(asked.strengths)];
        const { complete } = steps;
        if (complete?.by === caller.userId && complete.did.strengths.join() === strengths.join()) return null;
        mustWait(open);
        if (isWaitingForScores(attempt)) throw new ApiError('SCORES_FIRST');
        // What the rules say is there within seconds. Without it nobody knows whether something was unsafe.
        if (!doc?.byRules) throw refused(attempt);
        await mustHaveRead(caller, open, asked.rev);
        const results = resultsNow(doc, steps);
        const strange = strengths.findIndex((goal) => !SHOWN.includes(results.get(goal) ?? ''));
        if (strange !== -1) throw wrongField(`strengths.${strange}`, 'not_shown');
        await finish(caller, open, strengths, session);
        return { before: { status: attempt.status }, after: { status: 'reviewed' } };
      }),

    /**
     * Several at once, only those with nothing to look at (INV-13). Whatever is left out is named with its reason, and
     * an ID that the caller does not reach refuses the whole request.
     */
    async completeGroup(
      caller: Session,
      { attemptIds }: z.infer<typeof CompleteGroup>,
      language: Language,
      audit: AuditOfCall,
    ) {
      const ids = [...new Set(attemptIds)];
      const { notMarked: words } = await loadMessages(READY_LANGUAGES.find((one) => one === language) ?? 'en');
      return together(client, async (session) => {
        const scope: Scope<'attempt'> = await scopes.reviewable(caller, ids, session);
        const about = { attemptId: { $in: ids } };
        const visits = await attempts.list(scope, { _id: { $in: ids } }, { session });
        if (visits.length < ids.length) throw new ApiError('NOT_FOUND');
        const docs = await debriefs.list(scope, about, { session });
        const steps = Map.groupBy(await reviews.list(scope, about, { session }), ({ attemptId }) => attemptId);
        const judged = await judgedGoals(caller, visits);
        const marked: string[] = [];
        const skipped: { attemptId: string; why: string }[] = [];
        for (const id of ids) {
          const attempt = visits.find(({ _id }) => _id === id);
          if (!attempt) throw new ApiError('NOT_FOUND');
          const doc = docs.find(({ attemptId }) => attemptId === id);
          const open = { scope, attempt, doc, steps: stepsOf(steps.get(id) ?? []) };
          const why = whyNot(caller, open, judged(attempt));
          if (why) {
            skipped.push({ attemptId: id, why: words[why] });
            continue;
          }
          await finish(caller, open, [], session);
          marked.push(id);
        }
        if (marked.length === 0) audit.nothingChanged();
        else
          await audit.record(
            marked.map((id) => ({ target: target(id), after: { status: 'reviewed' } })),
            { session },
          );
        return { marked, skipped };
      });
    },
  };
}
export type ReviewService = ReturnType<typeof createReview>;

const titleOf = ({ title }: AttemptDoc) => ({ ...title, en: title.en ?? '' });

/** The results as they are now: the last changed one of each goal, or else the first. */
const resultsNow = (doc: DebriefDoc | undefined, steps: Steps): ReadonlyMap<string, string> =>
  new Map([...firstResults(doc), ...[...lastChanges(steps)].map(([goal, { result }]) => [goal, result] as const)]);

/** What was scored before anybody saw the results is not what they say now. */
function scoresDiffer(doc: DebriefDoc | undefined, steps: Steps): boolean {
  const results = resultsNow(doc, steps);
  return steps.scores?.did.results.some(({ criterionId, result }) => results.get(criterionId) !== result) ?? false;
}
