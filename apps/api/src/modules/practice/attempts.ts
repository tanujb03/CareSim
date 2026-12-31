import { createHash } from 'node:crypto';
import type { AttemptView, ListAttempts, TurnView } from '@caresim/contracts';
import type { ClientSession, Db, Filter } from 'mongodb';
import type { z } from 'zod';
import { now } from '../../clock.ts';
import type { AttemptDoc } from '../../data/collections.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes, type Way } from '../../data/scope.ts';
import { attemptsThatAre } from '../../data/time.ts';
import type { Device } from '../../http/device.ts';
import { ApiError } from '../../http/errors.ts';
import type { Session, SignIn } from '../../http/session.ts';
import { same } from '../../keyed.ts';
import { createAskForDebrief } from '../debrief/ask.ts';
import { createForTrainee } from './for-trainee.ts';
import { attemptFor, elsewhere, summaryOf, turnsFor } from './view.ts';
import type { Viewer } from './who-sees.ts';

type Status = AttemptDoc['status'];

/** Of a key with 256 bits of chance, so nobody can work it back. */
export const hashOfKey = (key: string): string => createHash('sha256').update(key).digest('hex');
/** Taken away when an attempt closes: it blocks nobody any more, and an unfinished turn cannot be saved afterwards. */
export const CLOSING = ['openKey', 'claim'] as const;

export const isOpen = ({ status }: Pick<AttemptDoc, 'status'>): boolean => status === 'active' || status === 'paused';
export const isActiveDevice = ({ device }: AttemptDoc, sent: Device | undefined): boolean =>
  sent !== undefined && sent.no === device.no && same(hashOfKey(sent.key), device.hash);
/** With the time, so that the old device can say when (screen Elsewhere). Nothing else about the visit. */
export const deviceMoved = ({ device }: AttemptDoc): ApiError =>
  new ApiError('DEVICE_MOVED', device.no > 1 ? { details: { at: device.since.toISOString() } } : {});
export const isClaimed = ({ claim }: AttemptDoc): boolean => claim !== undefined && claim.until > now();
export const notClaimed = (): Filter<AttemptDoc> => ({
  $or: [{ claim: { $exists: false } }, { 'claim.until': { $lte: now() } }],
});

type Step = {
  /** Where the table of SDD 5.3 lets it begin. */
  readonly from: readonly Status[];
  readonly to: Status;
  /** A turn in progress is waited for, or thrown away. */
  readonly turn: 'waits' | 'is dropped';
};
const PAUSE: Step = { from: ['active'], to: 'paused', turn: 'waits' };
const RESUME: Step = { from: ['paused'], to: 'active', turn: 'is dropped' };
const FINISH: Step = { from: ['active'], to: 'completed', turn: 'waits' };
const ABANDON: Step = { from: ['active', 'paused'], to: 'abandoned', turn: 'is dropped' };
/** "A real person needs help now": nothing is waited for, and no reason is kept. */
const STOP: Step = { from: ['active', 'paused'], to: 'stopped', turn: 'is dropped' };
/** Each time, somebody else was faster. More than this cannot happen by chance. */
const MOST_TRIES = 5;

/** Whose eyes these are, for an attempt that `scopes.attempt` has let through. */
export function viewerOf(caller: Session, doc: AttemptDoc, by: Way): Viewer {
  if (doc.traineeId === caller.userId) return isOpen(doc) ? 'traineeDuring' : 'traineeAfter';
  return by === 'trainer' ? 'trainer' : 'assessor';
}

export function createAttempts(db: Db, wake?: () => void) {
  const scopes = createScopes(db);
  const attempts = scoped(db, 'attempts');
  const versions = scoped(db, 'scenarioVersions');
  const turns = scoped(db, 'turns');
  const asked = createAskForDebrief(db);
  const forTrainee = createForTrainee(db);

  async function read(caller: Session, id: string) {
    const scope = await scopes.attempt(caller, id);
    const doc = await attempts.get(scope, id);
    return { doc, scope, viewer: viewerOf(caller, doc, scope.by) };
  }
  type Read = Awaited<ReturnType<typeof read>>;

  const contentOf = async (caller: Session, { versionId }: AttemptDoc) =>
    (await versions.get(scopes.centre(caller), versionId)).content;
  const turnsOf = ({ doc, scope }: Read) => turns.list(scope, { attemptId: doc._id });

  const shown = async (caller: Session, one: Read): Promise<AttemptView> => {
    const [content, saved] = [await contentOf(caller, one.doc), await turnsOf(one)];
    return attemptFor(one.viewer, one.doc, content, saved, await forTrainee(caller, one.doc, content, saved));
  };

  /**
   * One step of the table in SDD 5.3. The question that allows it is asked again in the very write, so of two at once
   * only one happens, and the other hears why not.
   */
  async function take(
    caller: Session,
    id: string,
    device: Device | undefined,
    { from, to, turn }: Step,
    more: Partial<Pick<AttemptDoc, 'resumedAt'>> = {},
  ): Promise<AttemptDoc> {
    const mine = scopes.self(caller);
    for (let tries = 0; tries < MOST_TRIES; tries++) {
      const doc = await attempts.get(mine, id);
      if (!isActiveDevice(doc, device)) throw deviceMoved(doc);
      if (!from.includes(doc.status)) throw new ApiError('INVALID_STATE', { details: { status: doc.status } });
      if (turn === 'waits' && isClaimed(doc)) throw new ApiError('TURN_IN_PROGRESS');
      const stillSo: Filter<AttemptDoc> = {
        $and: [
          { 'device.no': doc.device.no, 'device.hash': doc.device.hash },
          { $or: from.map(attemptsThatAre) },
          ...(turn === 'waits' ? [notClaimed()] : []),
        ],
      };
      const closes = !isOpen({ status: to });
      const saved = await attempts.noteIf(
        mine,
        id,
        stillSo,
        { status: to, updatedAt: now(), ...more },
        { without: closes ? CLOSING : ['claim'] },
      );
      if (saved) return saved;
    }
    throw new Error('An attempt changed again and again while one step was taken');
  }
  /** Read again after the step, because the visit may be over now. */
  const step = async (...asked: Parameters<typeof take>) => {
    await take(...asked);
    return shown(asked[0], await read(asked[0], asked[1]));
  };

  /** For a request sent twice: it is already so. Only the active device hears that. */
  async function isAlready(caller: Session, id: string, device: Device | undefined, status: Status): Promise<boolean> {
    const doc = await attempts.get(scopes.self(caller), id);
    return doc.status === status && isActiveDevice(doc, device);
  }

  return {
    /** The caller's own, the newest first. */
    async list(caller: Session, { kind, scenarioId, status, limit, cursor }: z.infer<typeof ListAttempts>) {
      const ask: Filter<AttemptDoc> = {
        $and: [
          { ...(kind ? { kind } : {}), ...(scenarioId ? { scenarioId } : {}) },
          ...(status ? [attemptsThatAre(status)] : []),
        ],
      };
      const page = { limit, ...(cursor === undefined ? {} : { cursor }) };
      const { items, next } = await attempts.page(scopes.self(caller), ask, page);
      return { items: items.map(summaryOf), ...(next === undefined ? {} : { next }) };
    },

    /** While it is open, only the active device sees more than a stub, and a trainer is on another one (INV-07). */
    async get(caller: Session, id: string, device: Device | undefined, signIn?: SignIn): Promise<AttemptView> {
      const one = await read(caller, id);
      const isTheirs = one.viewer === 'traineeDuring';
      if (!isOpen(one.doc) || (isTheirs && isActiveDevice(one.doc, device))) return shown(caller, one);
      // The sign-in tells, as at the move itself: this one only opens its tab again.
      return elsewhere(one.doc, isTheirs && one.doc.device.signInId === signIn?.id);
    },

    /** What was said, once the visit is over. */
    async transcript(caller: Session, id: string): Promise<{ items: TurnView[] }> {
      const one = await read(caller, id);
      if (isOpen(one.doc)) throw new ApiError('INVALID_STATE', { details: { status: one.doc.status } });
      return { items: turnsFor(one.viewer, one.doc, await contentOf(caller, one.doc), await turnsOf(one)) };
    },

    /**
     * Every 15 seconds from the page: whether it is still the active device, and where the visit stands. It writes
     * nothing. The time away comes with the signals (S5-05).
     */
    async heartbeat(caller: Session, id: string, device: Device | undefined) {
      const doc = await attempts.get(scopes.self(caller), id);
      if (!isActiveDevice(doc, device)) throw deviceMoved(doc);
      return { status: doc.status, n: doc.n };
    },

    async pause(caller: Session, id: string, device: Device | undefined): Promise<AttemptView> {
      const isDone = await isAlready(caller, id, device, 'paused');
      return isDone ? shown(caller, await read(caller, id)) : step(caller, id, device, PAUSE);
    },

    /** Out of a real emergency. A visit that is over already stays as it is, so nobody gets back a try that was used. */
    async stop(caller: Session, id: string, device: Device | undefined): Promise<AttemptView> {
      const isDone = await isAlready(caller, id, device, 'stopped');
      return isDone ? shown(caller, await read(caller, id)) : step(caller, id, device, STOP);
    },

    async resume(caller: Session, id: string, device: Device | undefined): Promise<AttemptView> {
      const isDone = await isAlready(caller, id, device, 'active');
      return isDone ? shown(caller, await read(caller, id)) : step(caller, id, device, RESUME, { resumedAt: now() });
    },

    async finish(caller: Session, id: string, device: Device | undefined): Promise<AttemptView> {
      // Not one transaction with the step: if the server stops in between, opening the feedback asks for it again.
      await asked.byRules(await take(caller, id, device, FINISH));
      wake?.();
      return shown(caller, await read(caller, id));
    },
    abandon: (caller: Session, id: string, device: Device | undefined) => step(caller, id, device, ABANDON),
  };
}

/**
 * "Saving the draft ends its open previews, because the rules underneath have changed" (SDD 5.3). For the studio, in the
 * transaction that saves the draft. A turn that is worked on there cannot be saved any more.
 */
export function createEndPreviews(db: Db) {
  const scopes = createScopes(db);
  const attempts = scoped(db, 'attempts');
  return async (caller: Session, versionId: string, session: ClientSession): Promise<number> =>
    attempts.noteAll(
      await scopes.previews(caller, versionId, session),
      { kind: 'preview', versionId },
      { status: 'abandoned', updatedAt: now() },
      { session, without: CLOSING },
    );
}
