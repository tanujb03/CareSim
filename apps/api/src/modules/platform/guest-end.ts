import type { ClientSession, Db } from 'mongodb';
import { now } from '../../clock.ts';
import { forgetGuest } from '../../data/guest-centre.ts';
import { system } from '../../data/repository.ts';
import { createQueue, type JobKinds } from './jobs.ts';

const GUEST_END = 'guest.end';
const jobId = (guestVisit: unknown) => `${GUEST_END}:${guestVisit}`;
/** A turn that was sent in the last second is saved by then, so nothing comes after the deletion. */
const AFTER = 5 * 60_000;

/** Asked for together with the guest, so that none is forgotten. What is overdue runs first after a sleep. */
export function createGuestEnd(db: Db) {
  const queue = createQueue(db);
  return (guestVisit: string, until: Date, session: ClientSession): Promise<void> => {
    const runAt = new Date(until.getTime() + AFTER);
    return queue.add({ _id: jobId(guestVisit), kind: GUEST_END, payload: { guestVisit }, runAt }, { session });
  };
}

export const guestEndWork = (db: Db): JobKinds => ({
  [GUEST_END]:
    async ({ payload: { guestVisit } }) =>
    (session) =>
      forgetGuest(db, guestVisit, jobId(guestVisit), session),
});

/** At each start: a deletion that had failed five times is tried anew, so nothing of a guest stays for good. */
export async function endGuestsAgain(db: Db): Promise<void> {
  const again = { $set: { status: 'waiting', runAt: now(), tries: 0 } } as const;
  await system(db, 'jobs').updateMany({ kind: GUEST_END, status: 'failed' }, again);
}
