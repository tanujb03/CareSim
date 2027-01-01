import type { Thought } from '@caresim/ai';
import type {
  CopilotEvents,
  CopilotRun,
  CopilotScreen,
  StartCopilot,
  StepCopilot,
  StopCopilot,
} from '@caresim/contracts';
import { copilotText, type Language } from '@caresim/lang';
import type { Db } from 'mongodb';
import type { z } from 'zod';
import { now } from '../../clock.ts';
import type { AttemptDoc, CopilotRunDoc } from '../../data/collections.ts';
import { ownMemberships } from '../../data/own-memberships.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { attemptsThatAre, COPILOT_RUNS_KEPT } from '../../data/time.ts';
import { ApiError } from '../../http/errors.ts';
import { type CountStore, secondsUntil } from '../../http/limits.ts';
import type { Session } from '../../http/session.ts';
import { newToken } from '../../keyed.ts';
import type { Identity } from '../identity/service.ts';
import type { CopilotMind } from './mind.ts';
import { createNames, type Hidden, openAll } from './names.ts';
import { createSecrets } from './secrets.ts';
import {
  CHANGES_WITHOUT_PLAN,
  changesIn,
  type Kept,
  LIMITS_OF_A_RUN,
  MOST_KEPT,
  type Move,
  nextMove,
  type Result,
} from './steps.ts';
import { createTruth, type Ending } from './truth.ts';

// A run of the Copilot (SDD 14.3): a request, and what became of it, step by step. The model proposes. What goes out is
// decided here, by the list of controls that the browser has just sent.

const DAY = 24 * 60 * 60;
/** One call of a model takes 10 seconds at most, and it may be asked three times. */
const CLAIM_MS = 45_000;
/** For one thought: the call, and once more if its answer could not be read. */
const TRIES = 2;
export type Budget = {
  /** Requests of one person in a day. */
  readonly requests: number;
  /** Calls of the model in a day, for everybody together. The rest of the day's calls is for visits. */
  readonly calls: number;
};
export const BUDGET: Budget = { requests: 5, calls: 60 };

type Events = typeof CopilotEvents;
type Sent = { [E in keyof Events]: { readonly event: E; readonly data: z.input<Events[E]> } }[keyof Events];
export type Tell = <E extends keyof Events & string>(event: E, data: z.input<Events[E]>) => void;
type Status = CopilotRunDoc['status'];
/** What this answer changes in the run, and what the browser hears. Only the last event ends the answer. */
type Outcome = { readonly changes: Partial<CopilotRunDoc>; readonly first?: readonly Sent[]; readonly last: Sent };

export type CopilotParts = {
  readonly db: Db;
  readonly identity: Pick<Identity, 'languageOf'>;
  readonly mind: CopilotMind;
  readonly counts: CountStore;
  readonly budget?: Budget;
};

const BECAUSE: Readonly<Record<(Move & { do: 'think' })['because'], string | undefined>> = {
  begin: undefined,
  done_here: 'The steps for the last page are done. This is the page now.',
  failed: 'The last step did not work.',
  changed: 'The person stopped you and changed something. Look at the page again.',
  gone: 'The next control is not on the page any more.',
  off: 'The next control cannot be used now.',
  critical: 'Only a person may press the next control.',
  theirs: 'The person types the names of new people. Ask them to.',
  not_for_this: 'That cannot be done with the next control.',
};

const CANNOT = {
  not_on_page: 'notOnPage',
  only_the_person: 'onlyYou',
  not_understood: 'notUnderstood',
  not_in_caresim: 'notInCareSim',
  none: 'cannot',
} as const satisfies Record<Thought['why'], Ending>;
const OPEN = { status: { $nin: ['done', 'stopped'] satisfies Status[] } };

export function createRuns({ db, identity, mind, counts, budget = BUDGET }: CopilotParts) {
  const scopes = createScopes(db);
  const runs = scoped(db, 'copilotRuns');
  const attempts = scoped(db, 'attempts');
  const memberships = ownMemberships(db);
  const { hide } = createNames(db);
  const { keepBack } = createSecrets(db);
  const truth = createTruth(db);

  /** "Refused while the person has an independent attempt open" (API 4.11, INV-11). */
  async function mustBeOn(caller: Session): Promise<void> {
    const open = { $or: [attemptsThatAre('active'), attemptsThatAre('paused')] };
    const mine = { $and: [open, { mode: 'independent' as AttemptDoc['mode'] }] };
    // In every centre of theirs, not only the one they are in now.
    const own = (await memberships.of(caller.userId)).map(({ centreId }) => centreId);
    for (const centreId of new Set([...(caller.centreId === undefined ? [] : [caller.centreId]), ...own]))
      if ((await attempts.count(scopes.self({ ...caller, centreId }), mine)) > 0) throw new ApiError('COPILOT_OFF');
  }
  /** No help any more today: says when it comes back, and never why. */
  const busyUntil = (until: Date) =>
    new ApiError('AI_BUSY', {
      retryAfter: secondsUntil(until),
      details: { usedUp: true, until: until.toISOString() },
    });

  async function mustHaveRequestsLeft({ userId, guestVisit }: Session): Promise<void> {
    // All guests are the same few people, so each visit of one is counted by itself.
    const { count, until } = await counts.add('copilot_requests', guestVisit ?? userId, DAY);
    if (count > budget.requests) throw busyUntil(until);
  }

  /** One thought, and how many calls the run has made with it. They are saved first, so a fault gives none of them back. */
  async function think(caller: Session, doc: CopilotRunDoc, screen: CopilotScreen, move: Move & { do: 'think' }) {
    const { count, until } = await counts.add('copilot_calls', 'everybody', DAY);
    if (count > budget.calls) throw busyUntil(until);
    const save = (calls: number) =>
      runs.noteIf(scopes.self(caller), doc._id, { 'claim.token': doc.claim?.token ?? '' }, { calls });
    if (!(await save(doc.calls + 1))) throw new ApiError('INVALID_STATE', { details: { status: 'stopped' } });
    const because = BECAUSE[move.because];
    const done = doc.steps.map(({ did, result }) => `${did}: ${result}`);
    const { request, answers } = doc;
    // An answer without the right shape is asked for once more, if neither the run nor the day is at its end.
    const most = Math.min(TRIES, LIMITS_OF_A_RUN.calls - doc.calls, budget.calls - count + 1);
    const tries = { left: most };
    const thought = await mind(
      { request, screen, done, answers, ...(because === undefined ? {} : { because }) },
      AbortSignal.timeout(CLAIM_MS),
      tries,
    );
    const calls = doc.calls + Math.max(1, most - tries.left);
    if (calls > doc.calls + 1) {
      await counts.add('copilot_calls', 'everybody', DAY);
      await save(calls);
    }
    if (!thought.ok && thought.why === 'used_up') throw new ApiError('AI_BUSY', { details: { usedUp: true } });
    // Nobody is there to ask, or every one of them is failing: it may be better in a minute.
    if (!thought.ok) throw new ApiError('AI_BUSY', { retryAfter: 60 });
    return { thought: thought.data, calls };
  }

  const didText = ({ action, controlId, value = '' }: Kept, screen: CopilotScreen, language: Language) => {
    const what = screen.controls.find(({ id }) => id === controlId)?.label ?? controlId;
    return copilotText(action, language, { what, value });
  };
  const TO = { click: 'toClick', type: 'toType', choose: 'toChoose' } as const;
  const toDo = (step: Kept, screen: CopilotScreen, language: Language): Kept => {
    const what = screen.controls.find(({ id }) => id === step.controlId)?.label ?? step.controlId;
    return { ...step, to: copilotText(TO[step.action], language, { what, value: step.value ?? '' }) };
  };

  function sendStep(doc: CopilotRunDoc, screen: CopilotScreen, step: Kept, language: Language): Outcome {
    const n = doc.n + 1;
    const { to = '', ...sent } = step;
    const about = {
      did: didText(step, screen, language),
      to,
      changes: step.action !== 'type' && changesIn([step], screen.controls) > 0,
    };
    const steps = [...doc.steps, { n, ...about, result: '', worked: false, failed: false, confirmed: false }];
    return { changes: { n, steps, status: 'working' }, last: { event: 'step', data: { n, ...sent } } };
  }
  function handOver(doc: CopilotRunDoc, screen: CopilotScreen, controlId: string, language: Language): Outcome {
    const n = doc.n + 1;
    const id = screen.controls.find((one) => one.id === controlId)?.id ?? controlId;
    const why = copilotText('handover', language);
    return {
      changes: { n, status: 'waiting_for_person', kept: [] },
      last: { event: 'handover', data: { n, controlId: id, why } },
    };
  }
  function end(status: Status, summary: string): Outcome {
    return { changes: { status, summary, kept: [] }, last: { event: 'done', data: { summary } } };
  }

  /** The last sentence says what the log holds, and not what a model believes (SDD 14.3). */
  async function endTruly(caller: Session, doc: CopilotRunDoc, how: Ending, language: Language) {
    const left = [...new Set([...doc.left, ...doc.kept.flatMap(({ to }) => to ?? [])])];
    const summary = await truth.summary(caller, { ...doc, left }, how, language);
    return end(how === 'finished' || how === 'health' ? 'done' : 'stopped', summary);
  }

  /** Turns what a model thinks into one answer. Nothing goes out that the page does not allow (INV-10). */
  async function follow(
    caller: Session,
    doc: CopilotRunDoc,
    screen: CopilotScreen,
    move: Move & { do: 'think' },
    language: Language,
  ) {
    const { thought, calls } = await think(caller, doc, screen, move);
    const counted = { calls, fails: move.fails, page: screen.page };
    const with_ = ({ changes, ...rest }: Outcome): Outcome => ({ changes: { ...counted, ...changes }, ...rest });
    const { next, words, choices, plan } = thought;
    if (next === 'health') return with_(await endTruly(caller, doc, 'health', language));
    if (next === 'done') return with_(await endTruly(caller, doc, 'finished', language));
    if (next === 'cannot') return with_(await endTruly(caller, doc, CANNOT[thought.why], language));
    if (next === 'ask') {
      const question = words.trim();
      if (question === '') return with_(await endTruly(caller, doc, 'cannot', language));
      const n = doc.n + 1;
      return with_({
        changes: { n, status: 'asking', asked: question, kept: [] },
        last: { event: 'ask', data: { n, question, options: choices } },
      });
    }
    const kept = thought.steps
      .slice(0, MOST_KEPT)
      .map(
        ({ action, control, value }): Kept =>
          toDo({ action, controlId: control, ...(value === null ? {} : { value }) }, screen, language),
      );
    const now_ = nextMove({ ...doc, ...counted, kept, startedAt: doc.createdAt }, screen, { ok: true }, now());
    if (now_.do === 'handover') return with_(handOver(doc, screen, now_.control.id, language));
    if (now_.do === 'stop') return with_(await endTruly(caller, { ...doc, kept }, 'stopped', language));
    // It named nothing that the page allows. Counted as a step that did not work, so that it cannot go on for ever.
    if (now_.do === 'think') return calls;
    const sent = sendStep({ ...doc, ...counted }, screen, now_.step, language);
    // "For tasks with more than two changes, the Copilot shows a short plan first." We count too, and do not only trust.
    const isLong = Math.max(thought.changes, changesIn(kept, screen.controls)) > CHANGES_WITHOUT_PLAN;
    const lines = plan.length > 0 ? plan : kept.map((one) => didText(one, screen, language));
    const isFirst = doc.steps.length === 0;
    return with_({
      ...sent,
      changes: { ...sent.changes, kept: [...now_.rest] },
      ...(isLong && isFirst ? { first: [{ event: 'plan' as const, data: { steps: lines } }] } : {}),
    });
  }

  /** The next answer for this page: a kept step, or what a model thinks about it. */
  async function answer(
    caller: Session,
    doc: CopilotRunDoc,
    screen: CopilotScreen,
    result: Result | undefined,
    language: Language,
  ) {
    let run = doc;
    let told = result;
    for (;;) {
      const move = nextMove({ ...run, startedAt: run.createdAt }, screen, told, now());
      if (move.do === 'step') {
        const sent = sendStep(run, screen, move.step, language);
        return { ...sent, changes: { ...sent.changes, kept: [...move.rest], fails: move.fails, calls: run.calls } };
      }
      if (move.do === 'handover') return handOver(run, screen, move.control.id, language);
      if (move.do === 'stop') return endTruly(caller, run, 'stopped', language);
      const outcome = await follow(caller, run, screen, move, language);
      if (typeof outcome !== 'number') return outcome;
      run = { ...run, calls: outcome, fails: move.fails, kept: [] };
      told = { ok: false, why: 'not_on_page' };
    }
  }

  /** Ends a run from outside, also in the middle of a thought. */
  async function close(caller: Session, before: CopilotRunDoc, how: 'stopped' | 'replaced') {
    // It may have been saved in the moment before.
    const confirmed = (await truth.savedIn(caller, before)).length > before.saved;
    const steps = before.steps.map((one) => (one.result === '' ? { ...one, confirmed } : one));
    const { changes } = await endTruly(caller, { ...before, steps }, how, await identity.languageOf(caller));
    return runs.noteIf(scopes.self(caller), before._id, OPEN, changes, { without: ['claim', 'asked'] });
  }

  /**
   * One person has one run: what the Copilot saves can then be told apart. The newer of two goes on. Each looks after it
   * is saved itself, so of two that start in one moment at least one sees the other, and both choose the same.
   */
  async function onlyThis(caller: Session, doc: CopilotRunDoc): Promise<void> {
    const others = await runs.list(scopes.self(caller), { $and: [OPEN, { _id: { $ne: doc._id } }] });
    const isNewer = (one: CopilotRunDoc) =>
      one.createdAt.getTime() === doc.createdAt.getTime() ? one._id > doc._id : one.createdAt > doc.createdAt;
    for (const one of others) if (!isNewer(one)) await close(caller, one, 'replaced');
    if (!others.some(isNewer)) return;
    await close(caller, doc, 'replaced');
    throw new ApiError('INVALID_STATE', { details: { status: 'stopped' } });
  }

  /** Saves first, and tells then. The same question sent again hears the same. */
  type Known = { readonly token: string; readonly key: string; readonly hidden: Hidden };
  async function save(caller: Session, id: string, { token, key, hidden }: Known, outcome: Outcome, tell: Tell) {
    const { first = [], last, changes } = outcome;
    const saved = await runs.noteIf(
      scopes.self(caller),
      id,
      { 'claim.token': token },
      { ...changes, last: { key, event: last.event, data: last.data as Record<string, unknown> } },
      { without: changes.asked === undefined ? ['claim', 'asked'] : ['claim'] },
    );
    // Stopped meanwhile: whatever was thought out is not wanted any more.
    if (!saved) throw new ApiError('INVALID_STATE', { details: { status: 'stopped' } });
    for (const { event, data } of [...first, last])
      tell(event as keyof Events & string, openAll(data, hidden) as never);
  }
  const release = (caller: Session, id: string, token: string) =>
    runs.noteIf(scopes.self(caller), id, { 'claim.token': token }, {}, { without: ['claim'] }).catch(() => undefined);
  const claimOf = () => ({ token: newToken(), until: new Date(now().getTime() + CLAIM_MS) });
  const retell = ({ last, hidden }: CopilotRunDoc, tell: Tell) => {
    if (last) tell(last.event as keyof Events & string, openAll(last.data, hidden) as never);
  };

  return {
    async start(caller: Session, given: z.infer<typeof StartCopilot>, tell: Tell): Promise<void> {
      const { id, request: asked, speed: _, ...seen } = given;
      await mustBeOn(caller);
      // Kept back before anything is made of it: the words on a control also go into the list of what was done.
      const screen = await keepBack(caller, seen);
      const { text: request, hidden } = await hide(caller, asked);
      const scope = scopes.self(caller);
      const claim = claimOf();
      const begun = now();
      const empty = {
        status: 'working' as const,
        steps: [],
        answers: [],
        kept: [],
        left: [],
        saved: 0,
        n: 0,
        calls: 0,
        fails: 0,
      };
      const { doc, isNew } = await runs.create(
        scope,
        { _id: id, request },
        {
          ...{ userId: caller.userId, createdAt: begun, page: screen.page, claim, hidden: { ...hidden }, ...empty },
          deleteBy: new Date(begun.getTime() + COPILOT_RUNS_KEPT),
          ...(caller.centreId === undefined ? {} : { begunIn: caller.centreId }),
        },
      );
      if (!isNew) {
        if (doc.last?.key !== 'start') throw new ApiError('INVALID_STATE', { details: { status: doc.status } });
        return retell(doc, tell);
      }
      try {
        await mustHaveRequestsLeft(caller);
        await onlyThis(caller, doc);
        const outcome = await answer(caller, doc, screen, undefined, await identity.languageOf(caller));
        await save(caller, id, { token: claim.token, key: 'start', hidden }, outcome, tell);
      } catch (error) {
        // Nothing was done yet, so the run ends here and the person may ask again.
        await runs.noteIf(scope, id, { 'claim.token': claim.token }, { status: 'stopped' }, { without: ['claim'] });
        throw error;
      }
    },

    async step(caller: Session, id: string, given: z.infer<typeof StepCopilot>, tell: Tell): Promise<void> {
      const { n, result, answer: said, ...seen } = given;
      await mustBeOn(caller);
      const scope = scopes.self(caller);
      const before = await runs.get(scope, id);
      const key = JSON.stringify([n, result.ok, result.why ?? '', said ?? '']);
      if (before.last?.key === key) return retell(before, tell);
      const refuse = (status: Status) => new ApiError('INVALID_STATE', { details: { status } });
      const isOpen = before.status !== 'done' && before.status !== 'stopped';
      if (!isOpen || before.n !== n || (before.status === 'asking') !== (said !== undefined))
        throw refuse(before.status);
      const claim = claimOf();
      const free = { $or: [{ claim: { $exists: false } }, { 'claim.until': { $lte: now() } }] };
      const doc = await runs.noteIf(scope, id, { $and: [{ n, status: before.status }, free] }, { claim });
      if (!doc) throw refuse('working');
      try {
        const screen = await keepBack(caller, seen);
        const language = await identity.languageOf(caller);
        const word = result.ok ? 'worked' : result.why === 'page_changed' ? 'changed' : 'failed';
        const saved = (await truth.savedIn(caller, doc)).length;
        const confirmed = saved > doc.saved;
        const last = doc.steps.find((one) => one.n === n && one.result === '');
        const told = { result: copilotText(word, language), worked: result.ok, failed: word === 'failed', confirmed };
        const steps = doc.steps.map((one) => (one === last ? { ...one, ...told } : one));
        // What did not work is missing until something is saved after it, or until it works.
        const missing = [...(last ? [last.to] : []), ...doc.kept.flatMap(({ to }) => to ?? [])];
        const left = confirmed
          ? []
          : result.ok
            ? doc.left.filter((one) => one !== last?.to)
            : [...new Set([...doc.left, ...missing])];
        const heard = said === undefined ? undefined : await hide(caller, said, doc.hidden);
        const hidden = heard?.hidden ?? doc.hidden;
        const answers = heard ? [...doc.answers, { question: doc.asked ?? '', answer: heard.text }] : doc.answers;
        const outcome = await answer(caller, { ...doc, steps, answers, left, saved }, screen, result, language);
        const changes = { steps, answers, left, saved, hidden: { ...hidden }, ...outcome.changes };
        await save(caller, id, { token: claim.token, key, hidden }, { ...outcome, changes }, tell);
      } catch (error) {
        await release(caller, id, claim.token);
        throw error;
      }
    },

    /** Also in the middle of a thought: what comes of it is then not told any more. */
    async stop(caller: Session, id: string, { by }: z.infer<typeof StopCopilot>): Promise<CopilotRun> {
      const scope = scopes.self(caller);
      const before = await runs.get(scope, id);
      const waits = { status: 'waiting_for_person' as const, kept: [] };
      const saved =
        by === 'critical'
          ? await runs.noteIf(scope, id, OPEN, waits, { without: ['claim', 'asked'] })
          : await close(caller, before, 'stopped');
      return view(saved ?? (await runs.get(scope, id)));
    },

    async list(caller: Session, { limit, cursor }: { limit: number; cursor?: string | undefined }) {
      const { items, next } = await runs.page(
        scopes.self(caller),
        {},
        { limit, ...(cursor === undefined ? {} : { cursor }) },
      );
      return { items: items.map(view), ...(next === undefined ? {} : { next }) };
    },
  };
}

const view = ({ _id, request, status, steps, summary, hidden }: CopilotRunDoc): CopilotRun => {
  const shown = steps.map(({ n, did, result }) => ({ n, did, result }));
  return openAll({ id: _id, request, status, steps: shown, ...(summary === undefined ? {} : { summary }) }, hidden);
};
