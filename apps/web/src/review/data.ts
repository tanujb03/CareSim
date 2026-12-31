import type { Evidence, Me, QueueItem } from '@caresim/contracts';
import { LIMITS } from '@caresim/contracts';
import { queryOptions } from '@tanstack/react-query';
import { call } from '../api/call.ts';
import { pages } from '../api/centre.ts';
import { again, of } from '../api/data.ts';

const limit = LIMITS.pageMax;
export type Show = 'waiting' | 'reviewed' | 'all';
/** One line of the list, and whether its review is over. */
export type Line = QueueItem & { readonly isReviewed: boolean };

/** The names of everything about reviews begin with this. */
export const REVIEW = ['review'];
const by = async (show: 'waiting' | 'reviewed', batchId: string | undefined, signal: AbortSignal): Promise<Line[]> => {
  const which = { show, limit, ...(batchId ? { batchId } : {}) };
  const { items } = await pages((cursor) =>
    call('review.queue', { query: { ...which, ...(cursor ? { cursor } : {}) } }, { signal }),
  );
  return items.map((item) => ({ ...item, isReviewed: show === 'reviewed' }));
};
/**
 * The visits that wait, those that are reviewed, or both, in the order of the API. The page and the number beside its
 * name in the menu are this one list.
 */
export const queue = (me: Me, show: Show, batchId?: string) =>
  queryOptions({
    queryKey: [...REVIEW, ...of(me), 'queue', show, batchId ?? 'every'],
    queryFn: async ({ signal }) =>
      show === 'all'
        ? // The API says of no visit whether it is reviewed, so the two are asked for one by one.
          (await Promise.all([by('waiting', batchId, signal), by('reviewed', batchId, signal)])).flat()
        : by(show, batchId, signal),
  });

/** Somebody waits for the feedback of a visit that has just ended. Each time is a line in the log, so not too often. */
const SLOWLY = 10_000;
export const evidenceKey = (me: Me, id: string) => [...REVIEW, ...of(me), 'one', id];
export const evidence = (me: Me, id: string) =>
  queryOptions({
    queryKey: evidenceKey(me, id),
    queryFn: ({ signal }) => call('review.get', { params: { id } }, { signal }),
    refetchInterval: ({ state }) => again(state) ?? (state.data?.status === 'preparing' ? SLOWLY : false),
    // Whoever only looks at another window has not opened the visit again.
    refetchOnWindowFocus: false,
  });

export const firstName = (name: string): string => name.split(' ')[0] ?? name;
export type Goal = Evidence['goals'][number] & {
  /** As it is now: a trainer's, or else the first. Missing: nobody has judged it. */
  readonly now: NonNullable<Evidence['criteria']>[number] | undefined;
};
export const goalsOf = ({ goals, criteria = [] }: Evidence): Goal[] =>
  goals.map((goal) => ({ ...goal, now: criteria.find(({ criterionId }) => criterionId === goal.criterionId) }));

/** The list somebody came from stays in the address, so that "Next visit" goes on in it. */
export type From = { readonly show: Show; readonly batchId: string | undefined };
export function fromOf(search: Pick<URLSearchParams, 'get'>): From {
  const show = search.get('show');
  return { show: show === 'reviewed' || show === 'all' ? show : 'waiting', batchId: search.get('batch') ?? undefined };
}
export function withFrom(path: string, { show, batchId }: From): string {
  const given = new URLSearchParams({
    ...(show === 'waiting' ? {} : { show }),
    ...(batchId ? { batch: batchId } : {}),
  });
  return given.size > 0 ? `${path}?${given}` : path;
}
