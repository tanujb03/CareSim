'use client';
import { control } from '@caresim/copilot';
import { BellIcon, Button } from '@caresim/ui';
import { useTranslations } from 'use-intl';
import { useMe } from '../../../api/data.ts';
import { isTrainee } from '../../../shell/roles.ts';
import { NotAllowed } from '../../../shell/trouble.tsx';

/** Nothing set (screen "HomeEmpty"). S3-01 brings the visits, and S3-07 the page to practise on. */
export default function Page() {
  const t = useTranslations();
  const me = useMe();
  if (!isTrainee(me)) return <NotAllowed belongsTo="Trainees" />;
  return (
    <div className="grid content-start gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="body soft">
          {me.name}
          {me.memberships.length > 1 && `, ${me.active?.centre}`}
        </p>
        <Button
          control={control('visits.messages')}
          kind="paper"
          icon={BellIcon}
          iconOnly
          count={me.unread}
          label={me.unread > 0 ? t('messages.waiting', { count: me.unread }) : t('messages.title')}
          href="/messages"
        />
      </div>
      <h1 className="sign">{t('visits.none')}</h1>
      <div className="empty">
        <span className="clay empty-stool" />
        <h2 className="heading">{t('visits.garlands')}</h2>
        <p className="body">{t('visits.onYourOwn')}</p>
      </div>
    </div>
  );
}
