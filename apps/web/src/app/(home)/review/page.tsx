'use client';
import { lazy, Suspense } from 'react';

const Queue = lazy(() => import('../../../review/queue.tsx'));

/** The screen Queue. */
export default function Page() {
  return (
    <Suspense>
      <Queue />
    </Suspense>
  );
}
