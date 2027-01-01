import { type Assignment, LIMITS, type LibraryItem, type Me } from '@caresim/contracts';
import { queryOptions } from '@tanstack/react-query';
import { call } from '../api/call.ts';
import { pages } from '../api/centre.ts';
import { of } from '../api/data.ts';

const limit = LIMITS.pageMax;

/** What there is to practise on one's own. `language`: only what can be done in it. */
export const library = (me: Me, language?: string) =>
  queryOptions({
    queryKey: ['library', ...of(me), language ?? 'every'],
    queryFn: async ({ signal }): Promise<LibraryItem[]> =>
      (
        await pages((cursor) => {
          const query = { limit, ...(language ? { language } : {}), ...(cursor ? { cursor } : {}) };
          return call('library.list', { query }, { signal });
        })
      ).items,
  });

/** They have begun it and not ended it, or have not done it yet. */
const isWaiting = ({ openAttemptId, myStatus }: Assignment) =>
  openAttemptId !== undefined || myStatus === 'not_started' || myStatus === 'open';
/** Nobody has paused it, and there is still a try left, or nobody counts them. One that is begun goes on in any case. */
const canGoIn = ({ openAttemptId, attemptsLeft, paused }: Assignment) =>
  openAttemptId !== undefined || (attemptsLeft !== 0 && !paused);
const byDue = (a: Assignment, b: Assignment) => (a.due < b.due ? -1 : 1);

/**
 * How the visits that were set stand on the page: who waits, first the one they have begun and then by its last day; whose
 * door is shut, because it is paused or no try is left; and what is done, but can be done once more.
 */
export function sorted(visits: readonly Assignment[]) {
  const open = visits.toSorted(
    (a, b) => Number(b.openAttemptId !== undefined) - Number(a.openAttemptId !== undefined) || byDue(a, b),
  );
  return {
    waiting: open.filter((one) => isWaiting(one) && canGoIn(one)),
    shut: open.filter((one) => isWaiting(one) && !canGoIn(one)),
    again: open.filter((one) => !isWaiting(one) && canGoIn(one)),
  };
}
