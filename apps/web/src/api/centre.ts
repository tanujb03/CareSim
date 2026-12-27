import type { CentreRole, Me } from '@caresim/contracts';
import { LIMITS } from '@caresim/contracts';
import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { call } from './call.ts';
import { of } from './data.ts';

type Page<T> = { items: T[]; next?: string | undefined };
/** Asks for one page after the other, at most this many. "more": there are others after them. */
export async function pages<T>(ask: (cursor?: string) => Promise<Page<T>>, most = Number.POSITIVE_INFINITY) {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let n = 0; n < most; n++) {
    const page = await ask(cursor);
    items.push(...page.items);
    cursor = page.next;
    if (cursor === undefined) break;
  }
  return { items, more: cursor !== undefined };
}
const limit = LIMITS.pageMax;

/** Everybody but trainees. */
const STAFF: readonly CentreRole[] = ['trainer', 'reviewer', 'manager', 'assessor', 'supervisor'];
export type View = 'everyone' | 'trainees' | 'staff' | 'invited';

type AskPeople = { role?: CentreRole; status?: 'invited' | 'active' | 'removed'; q?: string; batchId?: string };
const peopleBy = (ask: AskPeople, signal: AbortSignal, most?: number) =>
  pages((cursor) => call('people.list', { query: { ...ask, limit, ...(cursor ? { cursor } : {}) } }, { signal }), most);
/** IDs sort by time, so this is newest first, and everybody once. */
const together = <T extends { id: string }>(lists: { items: T[] }[]) =>
  [...new Map(lists.flatMap(({ items }) => items).map((one) => [one.id, one])).values()].sort((a, b) =>
    a.id < b.id ? 1 : -1,
  );

/** The names of all lists of people begin with this: whoever changes somebody makes them ask again. */
export const PEOPLE = ['people'];
export const people = (me: Me, view: View, search: string, most: number) =>
  queryOptions({
    queryKey: [...PEOPLE, ...of(me), view, search, most],
    queryFn: async ({ signal }) => {
      const q = search ? { q: search } : {};
      if (view === 'staff') {
        const lists = await Promise.all(STAFF.map((role) => peopleBy({ ...q, role }, signal)));
        return { items: together(lists), more: false };
      }
      const which: AskPeople =
        view === 'trainees' ? { role: 'trainee' } : view === 'invited' ? { status: 'invited' } : {};
      return peopleBy({ ...q, ...which }, signal, most);
    },
    // The list stays while the next one is on its way.
    placeholderData: keepPreviousData,
  });
/** Those who can train a batch, or who will once they accept. */
export const trainers = (me: Me) =>
  queryOptions({
    queryKey: [...PEOPLE, ...of(me), 'trainers'],
    queryFn: async ({ signal }) => (await peopleBy({ role: 'trainer' }, signal)).items,
  });
export const inBatch = (me: Me, batchId: string) =>
  queryOptions({
    queryKey: [...PEOPLE, ...of(me), 'batch', batchId],
    queryFn: async ({ signal }) => (await peopleBy({ batchId }, signal)).items,
  });
/** Also those who were removed: what they did is still in the log. */
export const everybody = (me: Me) =>
  queryOptions({
    queryKey: [...PEOPLE, ...of(me), 'everybody'],
    queryFn: async ({ signal }) =>
      together(await Promise.all([peopleBy({}, signal), peopleBy({ status: 'removed' }, signal)])),
  });

export const BATCHES = ['batches'];
const batchesBy = (status: 'active' | undefined, signal: AbortSignal) =>
  pages((cursor) =>
    call(
      'batches.list',
      { query: { limit, ...(status ? { status } : {}), ...(cursor ? { cursor } : {}) } },
      { signal },
    ),
  );
export const batches = (me: Me) =>
  queryOptions({
    queryKey: [...BATCHES, ...of(me)],
    queryFn: async ({ signal }) => (await batchesBy('active', signal)).items,
  });
/** Also the archived ones, for the names in the log. */
export const allBatches = (me: Me) =>
  queryOptions({
    queryKey: [...BATCHES, ...of(me), 'all'],
    queryFn: async ({ signal }) => (await batchesBy(undefined, signal)).items,
  });
export const batch = (me: Me, id: string) =>
  queryOptions({
    queryKey: [...BATCHES, ...of(me), 'one', id],
    queryFn: ({ signal }) => call('batches.get', { params: { id } }, { signal }),
  });
/** The same for everybody. A version of the course never changes. */
export const COURSES = queryOptions({
  queryKey: ['courses'],
  queryFn: async ({ signal }) => (await call('frameworks.list', {}, { signal })).items,
});

export const centre = (me: Me) =>
  queryOptions({
    queryKey: ['centre', ...of(me)],
    queryFn: ({ signal }) => call('centre.get', {}, { signal }),
  });
export const ACTIVITY = ['activity'];
/** Who changed the settings last. The centre itself does not say it, the log does. */
export const lastChange = (me: Me) =>
  queryOptions({
    queryKey: [...ACTIVITY, ...of(me), 'centre.update'],
    queryFn: async ({ signal }) =>
      (await call('audit.list', { query: { action: 'centre.update', limit: 1 } }, { signal })).items[0] ?? null,
  });
export type Span = { actorId?: string | undefined; from: string; to: string };
export const activity = (me: Me, { actorId, from, to }: Span, most: number) =>
  queryOptions({
    queryKey: [...ACTIVITY, ...of(me), actorId ?? 'everyone', from, to, most],
    queryFn: ({ signal }) => {
      const span = { from, to, limit: LIMITS.pageSize, ...(actorId ? { actorId } : {}) };
      return pages(
        (cursor) => call('audit.list', { query: { ...span, ...(cursor ? { cursor } : {}) } }, { signal }),
        most,
      );
    },
    placeholderData: keepPreviousData,
  });
