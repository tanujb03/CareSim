'use client';
import { useParams } from 'next/navigation';
import { lazy, Suspense } from 'react';

const Decide = lazy(() => import('../../../../../studio/decide.tsx'));

/** The screen ContentReview. */
export default function Page() {
  const { id, n } = useParams<{ id: string; n: string }>();
  return (
    <Suspense>
      <Decide id={id} n={Number(n)} />
    </Suspense>
  );
}
