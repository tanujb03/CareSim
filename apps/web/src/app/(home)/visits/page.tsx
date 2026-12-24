'use client';
import { useTranslations } from 'use-intl';
import { useMe } from '../../../api/data.ts';
import { isTrainee } from '../../../shell/home-shell.tsx';
import { NotAllowed } from '../../../shell/trouble.tsx';

/** Nothing set (screen "HomeEmpty"). S3-01 brings the visits, and S3-07 the page to practise on. */
export default function Page() {
  const t = useTranslations('visits');
  const me = useMe();
  if (!isTrainee(me)) return <NotAllowed belongsTo="Trainees" />;
  return (
    <div className="grid content-start gap-4">
      <p className="body soft">{me.name}</p>
      <h1 className="sign">{t('none')}</h1>
      <div className="empty">
        <span className="clay empty-stool" />
        <h2 className="heading">{t('garlands')}</h2>
        <p className="body">{t('onYourOwn')}</p>
      </div>
    </div>
  );
}
