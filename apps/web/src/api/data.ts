'use client';
import type { AnswerOf, Me, RouteId } from '@caresim/contracts';
import { QueryClient, queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { Called } from './addresses.ts';
import { CallFailed, call, type Extra, follow, type Sends } from './call.ts';

/** While nobody answers, we ask again by ourselves this often. */
export const ASK_AGAIN = 5000;
/** The screen Notifications: once a minute, only while the page is visible. */
const NEWS = 60_000;
/** As many as the API gives at once. */
const MESSAGES = 100;

export const codeOf = (error: unknown): CallFailed['code'] | undefined =>
  error instanceof CallFailed ? error.code : undefined;
/** It can pass without the person doing anything. */
export const willPass = (error: unknown): boolean => ['UNREACHABLE', 'DB_UNAVAILABLE'].includes(codeOf(error) ?? '');

type State = { error: Error | null; errorUpdateCount: number };
/** How long until we ask again by ourselves, if it can pass. For the database: 2, 4, then 8 seconds (API 7.2). */
export function again({ error, errorUpdateCount }: State): number | undefined {
  if (!willPass(error)) return undefined;
  return codeOf(error) === 'DB_UNAVAILABLE' ? Math.min(8000, 1000 * 2 ** errorUpdateCount) : ASK_AGAIN;
}

export const createData = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        // API 7.2: INTERNAL is asked once more at once.
        retry: (tried, error) => tried === 0 && codeOf(error) === 'INTERNAL',
        retryDelay: 0,
        // Otherwise a call without internet waits in silence, and looks like a server that is waking up.
        networkMode: 'always',
        refetchInterval: ({ state }) => again(state) ?? false,
      },
      mutations: { retry: false, networkMode: 'always' },
    },
  });

const orSooner = ({ state }: { state: State }) => again(state) ?? NEWS;

/** Also brings how many messages are unread, and tells soon when this device was signed out from another. */
export const ME = queryOptions({
  queryKey: ['me'],
  queryFn: ({ signal }) => call('me.get', {}, { signal }),
  refetchInterval: orSooner,
});
export const ALIVE = queryOptions({
  queryKey: ['alive'],
  queryFn: ({ signal }) => call('health.live', {}, { signal }),
});

/** Whether the server would do this for them. What it never does for a guest is not offered to one (SDD 17.1). */
export const useMay = (): ((id: RouteId) => boolean) => {
  const { allowed } = useMe();
  return (id) => allowed.includes(id);
};

/** Begins the name of whatever belongs to one person in one centre, so that nobody else is ever shown it. */
export const of = ({ id, active }: Me) => [id, active?.id ?? 'none'];
export const latest = (me: Me) =>
  queryOptions({
    queryKey: ['messages', ...of(me)],
    queryFn: ({ signal }) => call('notifications.list', { query: { limit: MESSAGES } }, { signal }),
    refetchInterval: orSooner,
  });
export const devices = (me: Me) =>
  queryOptions({
    queryKey: ['devices', ...of(me)],
    queryFn: ({ signal }) => call('me.sessions', {}, { signal }),
  });

/** Who is signed in. Only inside the pages for people who are: their frame waits until it is known. */
export function useMe(): Me {
  const { data } = useQuery(ME);
  if (!data) throw new Error('This page is only for people who are signed in');
  return data;
}

/** Does it with the value that proves it comes from our own page (API 2.2), and again if that may help. */
function useProof() {
  const data = useQueryClient();
  return useCallback(
    async <T>(work: (proof: Extra) => Promise<T>, extra: Extra): Promise<T> => {
      const me = data.getQueryData(ME.queryKey);
      const send = (as = me) => work({ ...extra, antiForgery: as?.antiForgery });
      try {
        return await send();
      } catch (error) {
        const code = codeOf(error);
        // The sign-in is over: Me hears the same, and its frame leads to the door.
        if (code === 'UNAUTHENTICATED') void data.invalidateQueries({ queryKey: ME.queryKey });
        // A critical call is never sent twice (API 2.4).
        if (extra.confirm !== undefined) throw error;
        if (code === 'INTERNAL') return send();
        if (code !== 'CSRF_FAILED') throw error;
        // The value was old. If somebody else has signed in meanwhile, in another tab, this is not theirs to do.
        const now = await data.fetchQuery({ ...ME, staleTime: 0 });
        if (now.id !== me?.id) throw error;
        return send(now);
      }
    },
    [data],
  );
}

/** Sends a change. */
export function useSend() {
  const proven = useProof();
  return useCallback(
    <K extends Called>(id: K, sends: Sends<K>, extra: Extra = {}): Promise<AnswerOf<K>> =>
      proven((proof) => call(id, sends, proof), extra),
    [proven],
  );
}
export type Send = ReturnType<typeof useSend>;

/** The same for a route that answers bit by bit. */
export function useFollow(): typeof follow {
  const proven = useProof();
  return useCallback((id, sends, extra, hear) => proven((proof) => follow(id, sends, proof, hear), extra), [proven]);
}
