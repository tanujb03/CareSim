'use client';
import { useCallback } from 'react';
import { useTranslations } from 'use-intl';
import { CallFailed } from '../api/call.ts';
import { wrongFields } from '../door/form.ts';

/** Whether it may have been said that somebody added something first. The page then shows it, and keeps what was typed. */
export const isBehind = (error: unknown): boolean => error instanceof CallFailed && error.code === 'EDIT_CONFLICT';

/** Why the API refused a step of a review, where the general words say too little. `name`: the trainee's. */
export function useRefused(name: string): (error: unknown) => string | undefined {
  const t = useTranslations('review');
  return useCallback(
    (error) => {
      if (isBehind(error) && error instanceof CallFailed) {
        const by: unknown = Reflect.get(Object(error.details), 'by');
        const who: unknown = Reflect.get(Object(by), 'name');
        return typeof who === 'string' && who !== '' ? t('changedBy', { name: who }) : t('changed');
      }
      const [problem] = wrongFields(error).values();
      const key = `problem.${problem as 'incomplete'}` as const;
      return problem !== undefined && t.has(key) ? t(key, { name }) : undefined;
    },
    [t, name],
  );
}
