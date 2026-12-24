'use client';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { CannotLoad } from './trouble.tsx';
import { Waking } from './waking.tsx';

/** Three of the four common states: loading, error and no internet. The fourth, empty, is the page's own. */
export function Gate<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return children(query.data);
  if (query.error) return <CannotLoad error={query.error} onTryAgain={() => void query.refetch()} />;
  return <Waking />;
}
