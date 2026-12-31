import type { ClientSession, Db } from 'mongodb';
import { forgetGuest } from '../../data/guest-centre.ts';
import { createQueue, type JobKinds } from './jobs.ts';

const GUEST_END = 'guest.end';
/** A turn that was sent in the last second is saved by then, so nothing comes after the deletion. */
const AFTER = 5 * 60_000;

/** Asked for together with the guest, so that none is forgotten. What is overdue runs first after a sleep. */
export function createGuestEnd(db: Db) {
  const queue = createQueue(db);
  return (guestVisit: string, until: Date, session: ClientSession): Promise<void> => {
    const runAt = new Date(until.getTime() + AFTER);
    return queue.add(
      { _id: `${GUEST_END}:${guestVisit}`, kind: GUEST_END, payload: { guestVisit }, runAt },
      { session },
    );
  };
}

export const guestEndWork = (db: Db): JobKinds => ({
  [GUEST_END]:
    async ({ payload: { guestVisit } }) =>
    (session) =>
      forgetGuest(db, guestVisit, session),
});
