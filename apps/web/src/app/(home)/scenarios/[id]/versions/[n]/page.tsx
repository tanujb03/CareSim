'use client';
import { useParams } from 'next/navigation';
import { lazy, Suspense } from 'react';

const OneVersion = lazy(() => import('../../../../../../studio/publish.tsx'));

/** The screen CopilotStops, without the Copilot. */
export default function Page() {
  const { id, n } = useParams<{ id: string; n: string }>();
  return (
    <Suspense>
      <OneVersion id={id} n={Number(n)} />
    </Suspense>
  );
}
