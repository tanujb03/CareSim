'use client';
import type { UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useRef } from 'react';
import { CannotLoad } from './trouble.tsx';
import { Waking } from './waking.tsx';

/** Three of the four common states: loading, error and no internet. The fourth, empty, is the page's own. */
export function Gate<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  // While it asks again the query forgets what went wrong. The page does not, or its words would come and go.
  const last = useRef<Error>(null);
  if (query.error) last.current = query.error;
  if (query.data !== undefined) return children(query.data);
  if (last.current) return <CannotLoad error={last.current} onTryAgain={() => void query.refetch()} />;
  return <Waking />;
}
