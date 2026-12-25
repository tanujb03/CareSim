'use client';
import { Waiting } from '@caresim/ui';
import { useTranslations } from 'use-intl';
import type { Standing } from '../api/critical.ts';
import { useProblem } from '../language/problems.ts';

/** What became of a critical act, in words. "refused" is for a page that knows better words than the general ones. */
export function StandingWords({ standing, refused }: { standing: Standing; refused?: string | undefined }) {
  const t = useTranslations('critical');
  const problem = useProblem();
  const { at } = standing;
  return (
    <>
      <div role="alert" className="empty:hidden">
        {(at === 'notDone' || at === 'notSent') && <p>{t(at)}</p>}
        {at === 'refused' && <p>{refused ?? problem(standing.error)}</p>}
      </div>
      {at === 'working' && <Waiting work what={t('working')} />}
      <div role="status" className="empty:hidden">
        {at === 'looking' && <p>{t('looking')}</p>}
      </div>
    </>
  );
}
