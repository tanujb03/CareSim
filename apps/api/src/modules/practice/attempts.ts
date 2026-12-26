import { createHash } from 'node:crypto';
import type { AttemptView, ListAttempts } from '@caresim/contracts';
import type { Db, Filter } from 'mongodb';
import type { z } from 'zod';
import { now } from '../../clock.ts';
import type { AttemptDoc } from '../../data/collections.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { attemptsThatAre } from '../../data/time.ts';
import type { Device } from '../../http/device.ts';
import { ApiError } from '../../http/errors.ts';
import type { Session } from '../../http/session.ts';
import { same } from '../../keyed.ts';
import { elsewhere, fullView, summaryOf } from './view.ts';

type Status = AttemptDoc['status'];

/** Of a key with 256 bits of chance, so nobody can work it back. */
export const hashOfKey = (key: string): string => createHash('sha256').update(key).digest('hex');
/** Taken away when an attempt closes: it blocks nobody any more, and an unfinished turn cannot be saved afterwards. */
export const CLOSING = ['openKey', 'claim'] as const;

export const isOpen = ({ status }: Pick<AttemptDoc, 'status'>): boolean => status === 'active' || status === 'paused';
export const isActiveDevice = ({ device }: AttemptDoc, sent: Device | undefined): boolean =>
  sent !== undefined && sent.no === device.no && same(hashOfKey(sent.key), device.hash);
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
/** Each time, somebody else was faster. More than this cannot happen by chance. */
const MOST_TRIES = 5;

export function createAttempts(db: Db) {
  const scopes = createScopes(db);
  const attempts = scoped(db, 'attempts');
  const versions = scoped(db, 'scenarioVersions');
  const turns = scoped(db, 'turns');

  async function shown(caller: Session, doc: AttemptDoc): Promise<AttemptView> {
    const { content } = await versions.get(scopes.centre(caller), doc.versionId);
    const saved = await turns.list(await scopes.attempt(caller, doc._id), { attemptId: doc._id });
    return fullView(
      doc,
      content,
      saved.toSorted((a, b) => a.n - b.n),
    );
  }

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
      if (!isActiveDevice(doc, device)) throw new ApiError('DEVICE_MOVED');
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
  const step = async (...asked: Parameters<typeof take>) => shown(asked[0], await take(...asked));

  /** For a request sent twice: it is already so. Only the active device hears that. */
  async function isAlready(caller: Session, id: string, device: Device | undefined, status: Status) {
    const doc = await attempts.get(scopes.self(caller), id);
    return doc.status === status && isActiveDevice(doc, device) ? doc : undefined;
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

    /** The caller's own only, until S3-02.5 decides what a trainer sees. */
    async get(caller: Session, id: string, device: Device | undefined): Promise<AttemptView> {
      const doc = await attempts.get(scopes.self(caller), id);
      return isOpen(doc) && !isActiveDevice(doc, device) ? elsewhere(doc) : shown(caller, doc);
    },

    async pause(caller: Session, id: string, device: Device | undefined): Promise<AttemptView> {
      const already = await isAlready(caller, id, device, 'paused');
      return already ? shown(caller, already) : step(caller, id, device, PAUSE);
    },

    async resume(caller: Session, id: string, device: Device | undefined): Promise<AttemptView> {
      const already = await isAlready(caller, id, device, 'active');
      return already ? shown(caller, already) : step(caller, id, device, RESUME, { resumedAt: now() });
    },

    finish: (caller: Session, id: string, device: Device | undefined) => step(caller, id, device, FINISH),
    abandon: (caller: Session, id: string, device: Device | undefined) => step(caller, id, device, ABANDON),
  };
}
