'use client';
import { lazy, Suspense } from 'react';
import { useTranslations } from 'use-intl';

// By itself, or the first load of this page would be too big (design section 20).
const Batches = lazy(() => import('../../../../centre/batches.tsx'));

/** The screen BatchEdit. */
export default function Page() {
  return (
    <div className="wide">
      <Suspense fallback={<h1 className="title">{useTranslations('batches')('title')}</h1>}>
        <Batches />
      </Suspense>
    </div>
  );
}
