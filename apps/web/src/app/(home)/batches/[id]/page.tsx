'use client';
import { useParams } from 'next/navigation';
import { lazy, Suspense } from 'react';

// By itself, or the first load of this page would be too big (design section 20).
const BatchPage = lazy(() => import('../../../../centre/batch-page.tsx'));

/** The screens BatchPage and NewCode. */
export default function Page() {
  const { id } = useParams<{ id: string }>();
  return (
    <div className="wide">
      <Suspense>
        <BatchPage id={id} />
      </Suspense>
    </div>
  );
}
