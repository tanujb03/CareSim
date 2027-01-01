'use client';
import { lazy, Suspense } from 'react';

const Reviews = lazy(() => import('../../../studio/reviews.tsx'));

/** What waits for a content reviewer. */
export default function Page() {
  return (
    <Suspense>
      <Reviews />
    </Suspense>
  );
}
