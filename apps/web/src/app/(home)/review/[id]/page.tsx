'use client';
import { useParams } from 'next/navigation';
import { lazy, Suspense } from 'react';

const OneReview = lazy(() => import('../../../../review/one-review.tsx'));

/** The screen Review. */
export default function Page() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense>
      <OneReview key={id} id={id} />
    </Suspense>
  );
}
