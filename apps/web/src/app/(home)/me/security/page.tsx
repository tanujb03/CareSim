'use client';
import { lazy, Suspense } from 'react';
import { useTranslations } from 'use-intl';
import { useMe } from '../../../../api/data.ts';
import { PageHead } from '../../../../shell/page-head.tsx';

// By itself, or the first load of this page would be too big (design section 20).
const Security = lazy(() => import('../../../../me/security.tsx'));

/** The screen MeSecurity. */
export default function Page() {
  const t = useTranslations('security');
  const title = t(useMe().secret === 'password' ? 'titlePassword' : 'title');
  return (
    <div className="grid content-start gap-4">
      <PageHead back="security.back" backLabel={t('back')} href="/me" title={title} />
      <Suspense>
        <Security />
      </Suspense>
    </div>
  );
}
