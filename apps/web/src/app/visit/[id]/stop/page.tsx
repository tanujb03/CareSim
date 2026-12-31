'use client';
import { useParams } from 'next/navigation';
import { lazy, Suspense } from 'react';
import { Stopped } from '../../../../visit/stopped.tsx';

const OpenVisit = lazy(() => import('../../../../visit/open-visit.tsx'));

/** The screen Emergency. The number to call is there before anything else is loaded. */
export default function Page() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense fallback={<Stopped />}>
      <OpenVisit id={id} />
    </Suspense>
  );
}
