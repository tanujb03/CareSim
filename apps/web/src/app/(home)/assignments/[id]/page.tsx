'use client';
import { useParams } from 'next/navigation';
import { lazy, Suspense } from 'react';

const OneVisit = lazy(() => import('../../../../assignments/one-visit.tsx'));

/** The screen AssignmentProgress. */
export default function Page() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense>
      <OneVisit id={id} />
    </Suspense>
  );
}
