'use client';
import { useTranslations } from 'use-intl';
import { deviceKeys } from './device-keys.ts';
import type { Attempt } from './visit.ts';

/** Where a visit leads when it is over or left. Whoever only tried a version goes back to where they decide about it. */
export function useWayOut(attempt: Pick<Attempt, 'id' | 'kind'> | undefined): { href: string; label?: string } {
  const t = useTranslations('practice');
  const back = attempt?.kind === 'preview' ? deviceKeys.wayBackOf(attempt.id) : undefined;
  return back === undefined ? { href: '/' } : { href: back, label: t('backToReview') };
}
