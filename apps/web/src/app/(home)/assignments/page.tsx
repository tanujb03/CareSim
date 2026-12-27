'use client';
import { lazy, Suspense } from 'react';

const List = lazy(() => import('../../../assignments/list.tsx'));

/** The screen Assignments. */
export default function Page() {
  return (
    <Suspense>
      <List />
    </Suspense>
  );
}
