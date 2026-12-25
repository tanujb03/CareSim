'use client';
import { lazy, Suspense } from 'react';
import { useTranslations } from 'use-intl';

// By itself, or the first load of this page would be too big (design section 20).
const SettingsForm = lazy(() => import('../../../../centre/settings-form.tsx'));

/** The screen CentreSettings. */
export default function Page() {
  return (
    <div className="wide">
      <h1 className="title">{useTranslations('settings')('title')}</h1>
      <Suspense>
        <SettingsForm />
      </Suspense>
    </div>
  );
}
