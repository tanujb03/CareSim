'use client';
import { lazy, Suspense } from 'react';
import { useTranslations } from 'use-intl';

// By itself, or the first load of this page would be too big (design section 20).
const ActivityLog = lazy(() => import('../../../../centre/activity-log.tsx'));

/** The screen Activity. */
export default function Page() {
  const t = useTranslations('activity');
  return (
    <div className="wide">
      <h1 className="title">{t('title')}</h1>
      <Suspense>
        <ActivityLog />
      </Suspense>
      <p className="small soft">{t('kept')}</p>
    </div>
  );
}
