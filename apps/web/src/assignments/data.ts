import type { Assignment, Me } from '@caresim/contracts';
import { LIMITS } from '@caresim/contracts';
import { queryOptions } from '@tanstack/react-query';
import { call } from '../api/call.ts';
import { pages } from '../api/centre.ts';
import { of } from '../api/data.ts';

const limit = LIMITS.pageMax;

/** The names of everything about set visits begin with this. */
export const ASSIGNMENTS = ['assignments'];
export const assignments = (me: Me, status: Assignment['status']) =>
  queryOptions({
    queryKey: [...ASSIGNMENTS, ...of(me), status],
    queryFn: async ({ signal }) =>
      (
        await pages((cursor) =>
          call('assignments.list', { query: { status, limit, ...(cursor ? { cursor } : {}) } }, { signal }),
        )
      ).items,
  });
export const assignment = (me: Me, id: string) =>
  queryOptions({
    queryKey: [...ASSIGNMENTS, ...of(me), 'one', id],
    queryFn: ({ signal }) => call('assignments.get', { params: { id } }, { signal }),
  });
export const progress = (me: Me, id: string) =>
  queryOptions({
    queryKey: [...ASSIGNMENTS, ...of(me), 'progress', id],
    queryFn: async ({ signal }) => (await call('assignments.progress', { params: { id } }, { signal })).items,
  });

/** Every scenario that is open to trainees now, with the number of that version. */
export const liveScenarios = (me: Me) =>
  queryOptions({
    queryKey: ['scenarios', ...of(me), 'live'],
    queryFn: async ({ signal }) =>
      (
        await pages((cursor) =>
          call('scenarios.list', { query: { status: 'published', limit, ...(cursor ? { cursor } : {}) } }, { signal }),
        )
      ).items.flatMap(({ id, title, live }) => (live === undefined ? [] : [{ id, title, n: live }])),
  });
/** Its languages. A published version never changes, but asking for one that is not chosen would be for nothing. */
export const languagesOf = (me: Me, id: string, n: number) =>
  queryOptions({
    queryKey: ['scenarios', ...of(me), id, n, 'languages'],
    queryFn: async ({ signal }) => (await call('versions.get', { params: { id, n } }, { signal })).languages,
    enabled: id !== '',
  });

export const isDone = (status: string): boolean => status === 'done' || status === 'late' || status === 'reviewed';
