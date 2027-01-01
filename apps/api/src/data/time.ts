import type { Filter } from 'mongodb';
import { now } from '../clock.ts';
import type { AttemptDoc, ScopedDocs, ScopedName } from './collections.ts';

const MINUTE = 60_000;
const PAUSED_AFTER = 30 * MINUTE; // SDD 5.3
const ABANDONED_AFTER = 7 * 24 * 60 * MINUTE; // SDD 5.3
/** What somebody asked the Copilot, and what it did. Counted from its beginning. */
export const COPILOT_RUNS_KEPT = 7 * 24 * 60 * MINUTE; // SDD 16.3
const before = (ms: number) => new Date(now().getTime() - ms);

/**
 * What an attempt is now, whatever was last saved (SDD 5.3, INV-21). Resuming starts the 30 minutes again.
 * The 7 days are counted from the last turn only.
 */
function attemptNow(saved: AttemptDoc): AttemptDoc {
  const { status, lastTurnAt, resumedAt } = saved;
  if (status !== 'active' && status !== 'paused') return saved;
  if (lastTurnAt <= before(ABANDONED_AFTER)) return { ...saved, status: 'abandoned' };
  const acted = resumedAt && resumedAt > lastTurnAt ? resumedAt : lastTurnAt;
  return acted <= before(PAUSED_AFTER) ? { ...saved, status: 'paused' } : saved;
}

const answersForNow = new WeakSet<object>();

/** Finds attempts by what they are now. Asking the database for `status` alone would find what they were. */
export function attemptsThatAre(status: AttemptDoc['status']): Filter<AttemptDoc> {
  const ask = whatIsNow(status);
  answersForNow.add(ask);
  return ask;
}

/**
 * For the save of a turn that was claimed in time. The 30 minutes may run out while he thinks, and that is not the
 * trainee's fault: the time was looked at with the claim (SDD 9.1, step 2).
 */
export function attemptsSavedAsActive(): Filter<AttemptDoc> {
  const ask: Filter<AttemptDoc> = { status: 'active' };
  answersForNow.add(ask);
  return ask;
}

/** Refuses a search for a saved status that time may have changed. Join attemptsThatAre() to others with $and. */
export function knowsTheTime<T>(name: ScopedName, ask: T): T {
  const asksForSaved = (part: unknown): boolean =>
    typeof part === 'object' &&
    part !== null &&
    !answersForNow.has(part) &&
    ('status' in part || Object.values(part).some(asksForSaved));
  if (name === 'attempts' && asksForSaved(ask)) throw new Error('Search attempts by status with attemptsThatAre()');
  return ask;
}

function whatIsNow(status: AttemptDoc['status']): Filter<AttemptDoc> {
  const [idle, gone] = [before(PAUSED_AFTER), before(ABANDONED_AFTER)];
  const open = { $in: ['active', 'paused'] satisfies AttemptDoc['status'][] };
  if (status === 'abandoned') return { $or: [{ status }, { status: open, lastTurnAt: { $lte: gone } }] };
  const acted = { $or: [{ lastTurnAt: { $gt: idle } }, { resumedAt: { $gt: idle } }] };
  if (status === 'active') return { $and: [{ status, lastTurnAt: { $gt: gone } }, acted] };
  if (status === 'paused')
    return { $and: [{ lastTurnAt: { $gt: gone } }, { $or: [{ status }, { status: 'active', $nor: [acted] }] }] };
  return { status };
}

const BY_TIME: { readonly [N in ScopedName]?: (saved: ScopedDocs[N]) => ScopedDocs[N] } = { attempts: attemptNow };

/** Every document that repository.ts reads passes here, so nobody can forget the time. */
export function asOfNow<N extends ScopedName>(name: N, saved: ScopedDocs[N]): ScopedDocs[N] {
  return BY_TIME[name]?.(saved) ?? saved;
}
