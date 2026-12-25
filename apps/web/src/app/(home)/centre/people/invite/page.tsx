'use client';
import { useControl } from '@caresim/copilot';
import { Link } from '@caresim/ui';
import { lazy, Suspense } from 'react';
import { useTranslations } from 'use-intl';

// By itself, or the first load of this page would be too big (design section 20).
const InviteForm = lazy(() => import('../../../../../centre/invite-form.tsx'));

/** The screen Invite. */
export default function Page() {
  const t = useTranslations('invite');
  const people = useTranslations('people')('title');
  const back = useControl('invite.back', { label: people, kind: 'link' });
  return (
    <div className="wide">
      <p className="crumb">
        <Link {...back} href="/centre/people">
          {people}
        </Link>
      </p>
      <h1 className="title">{t('title')}</h1>
      <Suspense>
        <InviteForm />
      </Suspense>
    </div>
  );
}
