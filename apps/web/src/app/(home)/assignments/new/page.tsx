'use client';
import { useSearchParams } from 'next/navigation';
import { lazy, Suspense } from 'react';

const SetVisit = lazy(() => import('../../../../assignments/set-visit.tsx'));

function Shown() {
  const draft = useSearchParams().get('draft') ?? undefined;
  return <SetVisit key={draft} draft={draft} />;
}

/** The screen AssignmentNew. With "?draft=" it goes on with one that was saved. */
export default function Page() {
  return (
    <Suspense>
      <Shown />
    </Suspense>
  );
}
