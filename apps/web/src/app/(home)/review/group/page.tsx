'use client';
import { lazy, Suspense } from 'react';

const Group = lazy(() => import('../../../../review/group.tsx'));

/** The screen GroupReview. */
export default function Page() {
  return (
    <Suspense>
      <Group />
    </Suspense>
  );
}
