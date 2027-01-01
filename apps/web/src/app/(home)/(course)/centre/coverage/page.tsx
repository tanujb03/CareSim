'use client';
import { lazy, Suspense } from 'react';
import { useTranslations } from 'use-intl';
import { useMe } from '../../../../../api/data.ts';
import { NotAllowed } from '../../../../../shell/trouble.tsx';
import { mayRead } from '../../../../../studio/life.ts';

// By itself, or the first load of this page would be too big (design section 20).
const Coverage = lazy(() => import('../../../../../studio/coverage.tsx'));

/** The screen Coverage. It stands apart from the other pages of the centre, because those are for managers alone. */
export default function Page() {
  const t = useTranslations('coverage');
  if (!mayRead(useMe())) return <NotAllowed belongsTo="Studio" />;
  return (
    <div className="wide">
      <h1 className="title">{t('title')}</h1>
      <Suspense>
        <Coverage />
      </Suspense>
    </div>
  );
}
