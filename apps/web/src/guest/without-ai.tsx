'use client';
import { control } from '@caresim/copilot';
import { Button } from '@caresim/ui';
import { useTranslations } from 'use-intl';

/** Leads a guest to the landing page, where Mr. Joshi answers also when no AI is left for today (SDD 12.6). */
export function WithoutAi({ kind }: { kind: 'chalk' | 'text' }) {
  const t = useTranslations('guest');
  return (
    <Button
      control={control('guest.landing')}
      kind={kind}
      {...(kind === 'chalk' && { className: 'w-full' })}
      label={t('withoutAi')}
      href="/"
    />
  );
}
