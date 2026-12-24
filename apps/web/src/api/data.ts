'use client';
import type { AnswerOf, Me } from '@caresim/contracts';
import { QueryClient, queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { Called } from './addresses.ts';
import { CallFailed, call, type Extra, type Sends } from './call.ts';

/** While nobody answers, we ask again by ourselves this often. */
const ASK_AGAIN = 5000;

export const codeOf = (error: unknown): CallFailed['code'] | undefined =>
  error instanceof CallFailed ? error.code : undefined;
/** It can pass without the person doing anything. */
export const willPass = (error: unknown): boolean => ['UNREACHABLE', 'DB_UNAVAILABLE'].includes(codeOf(error) ?? '');

export const createData = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        // Otherwise a call without internet waits in silence, and looks like a server that is waking up.
        networkMode: 'always',
        refetchInterval: ({ state }) => (willPass(state.error) ? ASK_AGAIN : false),
      },
      mutations: { retry: false, networkMode: 'always' },
    },
  });

export const ME = queryOptions({ queryKey: ['me'], queryFn: ({ signal }) => call('me.get', {}, { signal }) });
export const ALIVE = queryOptions({
  queryKey: ['alive'],
  queryFn: ({ signal }) => call('health.live', {}, { signal }),
});

/** Who is signed in. Only inside the pages for people who are: their frame waits until it is known. */
export function useMe(): Me {
  const { data } = useQuery(ME);
  if (!data) throw new Error('This page is only for people who are signed in');
  return data;
}

/** Sends a change, with the value that proves it comes from our own page (API 2.2). */
export function useSend() {
  const data = useQueryClient();
  return useCallback(
    async <K extends Called>(id: K, sends: Sends<K>, extra: Extra = {}): Promise<AnswerOf<K>> => {
      const once = () => call(id, sends, { ...extra, antiForgery: data.getQueryData(ME.queryKey)?.antiForgery });
      try {
        return await once();
      } catch (error) {
        // The sign-in is over: Me hears the same, and its frame leads to the door.
        if (codeOf(error) === 'UNAUTHENTICATED') void data.invalidateQueries({ queryKey: ME.queryKey });
        // The value was old. A critical call is never sent twice (API 2.4).
        if (codeOf(error) !== 'CSRF_FAILED' || extra.confirm !== undefined) throw error;
        await data.fetchQuery({ ...ME, staleTime: 0 });
        return once();
      }
    },
    [data],
  );
}
