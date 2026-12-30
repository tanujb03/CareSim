'use client';
import { useParams } from 'next/navigation';
import { lazy, Suspense } from 'react';
import { Waking } from '../../../shell/waking.tsx';

// By itself, or the first load of this page would be too big (design section 20).
const OpenVisit = lazy(() => import('../../../visit/open-visit.tsx'));

/** The screen Elsewhere, and what was said while the visit is here. S3-06 builds Practice in place of that. */
export default function Page() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense fallback={<Waking />}>
      <OpenVisit id={id} />
    </Suspense>
  );
}
