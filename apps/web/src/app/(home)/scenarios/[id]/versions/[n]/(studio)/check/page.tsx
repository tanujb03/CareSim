'use client';
import { lazy, Suspense } from 'react';

const Check = lazy(() => import('../../../../../../../../studio/check.tsx'));

/** The screen StudioCheck. */
export default function Page() {
  return (
    <Suspense>
      <Check />
    </Suspense>
  );
}
