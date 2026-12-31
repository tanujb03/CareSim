'use client';
import { lazy, Suspense } from 'react';

const Words = lazy(() => import('../../../../../../../../studio/words.tsx'));

/** The screen StudioWords. */
export default function Page() {
  return (
    <Suspense>
      <Words />
    </Suspense>
  );
}
