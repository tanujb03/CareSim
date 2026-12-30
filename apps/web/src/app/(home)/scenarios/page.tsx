'use client';
import { lazy, Suspense } from 'react';

const List = lazy(() => import('../../../studio/list.tsx'));

/** The screen Scenarios. */
export default function Page() {
  return (
    <Suspense>
      <List />
    </Suspense>
  );
}
