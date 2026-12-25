import type { Batch, Person } from '@caresim/contracts';
import { LIMITS } from '@caresim/contracts';
import { mayBeDone } from '../api/critical.ts';
import { codeOf } from '../api/data.ts';

/** Where somebody learns, and where they can: never in a batch that they train themselves. */
export function placesOf({ id, batches }: Person, known: readonly Batch[]) {
  const others = known.filter(({ trainers }) => !trainers.some((trainer) => trainer.id === id));
  return { learnsIn: others.filter((one) => batches.some((batch) => batch.id === one.id)), others };
}
/** Only trainees, and only if there is another batch. Whoever is in two can also be taken out of one of them. */
export function canMove(person: Person, known: readonly Batch[]): boolean {
  const { learnsIn, others } = placesOf(person, known);
  return person.roles.includes('trainee') && others.length > (learnsIn.length > 0 ? 1 : 0);
}

type Now = { rev: number; status: Batch['status']; memberIds: readonly string[] };
export type Calls = {
  load: (batchId: string) => Promise<Now>;
  save: (batchId: string, rev: number, memberIds: string[]) => Promise<unknown>;
  /**
   * Before looking again what became of a lost call. "away": nobody can be reached. "settle": a call that is still on
   * its way may arrive. False: nobody is here any more.
   */
  wait: (why: 'away' | 'settle') => Promise<boolean>;
};
/** Why somebody cannot be moved. Nothing was changed. */
export class CannotMove extends Error {
  override name = 'CannotMove';
  readonly why: 'archived' | 'full' | 'gone';
  constructor(why: CannotMove['why']) {
    super(why);
    this.why = why;
  }
}

/**
 * Changes who is in one batch, each time from what is saved now. Whatever another manager changed in between stays.
 * "wanted" gives nothing if it is so already. False: the answer was lost, we looked, and it is not so. As in
 * critical.ts, a "no" counts only when it is heard twice.
 */
async function change(batchId: string, wanted: (now: Now) => string[] | undefined, { load, save, wait }: Calls) {
  let lost = false;
  let heardNo = false;
  for (;;) {
    let now: Now;
    try {
      now = await load(batchId);
    } catch (error) {
      if (!lost || !mayBeDone(error)) throw error;
      if (await wait('away')) continue;
      return false;
    }
    const memberIds = wanted(now);
    if (!memberIds) return true;
    if (lost) {
      if (heardNo || !(await wait('settle'))) return false;
      heardNo = true;
      continue;
    }
    try {
      await save(batchId, now.rev, memberIds);
      return true;
    } catch (error) {
      if (mayBeDone(error)) lost = true;
      else if (codeOf(error) !== 'EDIT_CONFLICT') throw error;
    }
  }
}

const join = (id: string, to: string, calls: Calls) =>
  change(
    to,
    ({ status, memberIds }) => {
      if (memberIds.includes(id)) return undefined;
      if (status === 'archived') throw new CannotMove('archived');
      if (memberIds.length >= LIMITS.batchMembers) throw new CannotMove('full');
      return [...memberIds, id];
    },
    calls,
  );

/** An archived batch keeps its list: it is history. */
export const leave = (id: string, from: string, calls: Calls) =>
  change(
    from,
    ({ status, memberIds }) =>
      status === 'active' && memberIds.includes(id) ? memberIds.filter((one) => one !== id) : undefined,
    calls,
  );

/**
 * First into the new batch, then out of the old one. The other way round, somebody could be in no batch. "both": the
 * second step failed. If the first one fails, it throws, or says "notDone" after a lost answer: nothing was changed.
 */
export async function move(
  id: string,
  { from, to }: { from: string | undefined; to: string },
  calls: Calls,
): Promise<'moved' | 'both' | 'notDone'> {
  if (from !== undefined && !(await calls.load(from)).memberIds.includes(id)) {
    // Another manager was first. If they moved them to the same batch, all is as it should be.
    if ((await calls.load(to)).memberIds.includes(id)) return 'moved';
    throw new CannotMove('gone');
  }
  if (!(await join(id, to, calls))) return 'notDone';
  if (from === undefined) return 'moved';
  return (await leave(id, from, calls).catch(() => false)) ? 'moved' : 'both';
}
