import type { Me, Scenario, Version } from '@caresim/contracts';
import { LIMITS } from '@caresim/contracts';
import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { call } from '../api/call.ts';
import { COURSES, pages } from '../api/centre.ts';
import { of } from '../api/data.ts';

const limit = LIMITS.pageMax;
type Status = Version['status'];
export type View = 'all' | 'draft' | 'in_review' | 'published';

/** The names of everything about scenarios begin with this. The lists for setting a visit do too. */
export const SCENARIOS = ['scenarios'];
export const goals = (me: Me) =>
  queryOptions({
    queryKey: ['goals', ...of(me)],
    queryFn: async ({ signal }) => (await call('goals.list', {}, { signal })).items,
  });
/** A version of the course never changes. */
export const course = (id: string) =>
  queryOptions({
    queryKey: [...COURSES.queryKey, id],
    queryFn: ({ signal }) => call('frameworks.get', { params: { id } }, { signal }),
    staleTime: Number.POSITIVE_INFINITY,
    enabled: id !== '',
  });
/** Which published scenarios of this centre can show each criterion of a course. */
export const coverage = (me: Me, frameworkId: string) =>
  queryOptions({
    queryKey: [...SCENARIOS, ...of(me), 'coverage', frameworkId],
    queryFn: async ({ signal }) => (await call('coverage.get', { query: { frameworkId } }, { signal })).items,
  });

type Ask = { status?: Status; q?: string; criterionId?: string };
const by = async (ask: Ask, signal: AbortSignal): Promise<Scenario[]> =>
  (
    await pages((cursor) =>
      call('scenarios.list', { query: { ...ask, limit, ...(cursor ? { cursor } : {}) } }, { signal }),
    )
  ).items;
/**
 * The scenarios of one view. The API looks for words in the names. Those about a goal come with one question for each
 * goal that has the words.
 */
export const scenarios = (me: Me, view: View, q: string, criterionIds: readonly string[]) =>
  queryOptions({
    queryKey: [...SCENARIOS, ...of(me), 'list', view, q, ...criterionIds],
    queryFn: async ({ signal }) => {
      const status = view === 'all' ? {} : { status: view };
      const lists = await Promise.all([
        by({ ...status, ...(q ? { q } : {}) }, signal),
        ...criterionIds.map((criterionId) => by({ ...status, criterionId }, signal)),
      ]);
      return [...new Map(lists.flat().map((one) => [one.id, one])).values()].sort((a, b) => (a.id < b.id ? 1 : -1));
    },
    placeholderData: keepPreviousData,
  });

/** What waits for a reviewer. The page and the number beside its name in the menu are this one list. */
export const waiting = (me: Me) => scenarios(me, 'in_review', '', []);

export const versionKey = (me: Me, id: string, n: number) => [...SCENARIOS, ...of(me), id, n];
export const version = (me: Me, id: string, n: number) =>
  queryOptions({
    queryKey: versionKey(me, id, n),
    queryFn: ({ signal }) => call('versions.get', { params: { id, n } }, { signal }),
  });
/** What is different from an older version, a sentence each. "rev": it is asked again once somebody has changed it. */
export const changes = (me: Me, { scenarioId: id, n, rev }: Version, since: number | undefined) =>
  queryOptions({
    queryKey: [...versionKey(me, id, n), 'changes', since, rev],
    queryFn: async ({ signal }) =>
      since === undefined
        ? []
        : (await call('versions.compare', { params: { id, n }, query: { since } }, { signal })).items,
  });
export const scenario = (me: Me, id: string) =>
  queryOptions({
    queryKey: [...SCENARIOS, ...of(me), id, 'about'],
    queryFn: ({ signal }) => call('scenarios.get', { params: { id } }, { signal }),
  });
