'use client';
import { useParams } from 'next/navigation';
import { lazy, Suspense } from 'react';

// By itself, or the first load of this page would be too big (design section 20).
const BatchPeople = lazy(() => import('../../../../centre/batch-people.tsx'));

/** The screen NewCode, and the place where S3-10 builds the screen BatchPage. */
export default function Page() {
  const { id } = useParams<{ id: string }>();
  return (
    <div className="wide">
      <Suspense>
        <BatchPeople id={id} />
      </Suspense>
    </div>
  );
}
