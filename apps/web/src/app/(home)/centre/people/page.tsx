'use client';
import { control } from '@caresim/copilot';
import { Button } from '@caresim/ui';
import { lazy, Suspense } from 'react';
import { useTranslations } from 'use-intl';
import { useMay } from '../../../../api/data.ts';

// By itself, or the first load of this page would be too big (design section 20).
const PeopleList = lazy(() => import('../../../../centre/people-list.tsx'));

/** The screen People. */
export default function Page() {
  const t = useTranslations('people');
  const may = useMay();
  return (
    <div className="wide">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="title">{t('title')}</h1>
        {may('people.invite') && (
          <Button control={control('people.invite')} label={t('invite')} href="/centre/people/invite" />
        )}
      </div>
      <Suspense>
        <PeopleList />
      </Suspense>
    </div>
  );
}
