'use client';
import { useCallback } from 'react';
import { useFormatter, useTranslations } from 'use-intl';
import { CallFailed } from '../api/call.ts';

/** The one place that turns a failed call into words: what happened, what to do, and until when. */
export function useProblem(): (error: unknown) => string {
  const t = useTranslations();
  const format = useFormatter();
  return useCallback(
    (error) => {
      if (!(error instanceof CallFailed)) return t('errors.INTERNAL');
      const { code, opensAt } = error;
      if (code === 'UNREACHABLE') return t('trouble.cannotReach');
      // A code that is newer than this page has no words here yet.
      const sentence = t.has(`errors.${code}`) ? t(`errors.${code}`) : t('errors.INTERNAL');
      if (code !== 'SIGN_IN_LOCKED' || !opensAt) return sentence;
      const time = format.dateTime(opensAt, { hour: 'numeric', minute: '2-digit' });
      return `${sentence} ${t('trouble.opensAgain', { time })}`;
    },
    [t, format],
  );
}
