'use client';
import { lazy, Suspense } from 'react';

const Goals = lazy(() => import('../../../../../../../../studio/goals.tsx'));

/** The screen StudioGoals. */
export default function Page() {
  return (
    <Suspense>
      <Goals />
    </Suspense>
  );
}
