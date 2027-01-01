'use client';
import { lazy, Suspense } from 'react';

const People = lazy(() => import('../../../../../../../../studio/people.tsx'));

/** The screen StudioPeople. */
export default function Page() {
  return (
    <Suspense>
      <People />
    </Suspense>
  );
}
