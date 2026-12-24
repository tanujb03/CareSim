'use client';
import { control } from '@caresim/copilot';
import { Button } from '@caresim/ui';
import { useTranslations } from 'use-intl';
import { useSettings } from '../../api/settings.ts';
import { LanguageChoice } from '../../language/choice.tsx';
import { useProblem } from '../../language/problems.ts';
import { FootBar } from '../../shell/foot-bar.tsx';

/** The screen Language. */
export default function Page() {
  const t = useTranslations('welcome');
  const problem = useProblem();
  const { settings, change, error } = useSettings();
  return (
    <>
      <div className="grid max-w-[var(--width-text)] grow content-start gap-4 px-4 pt-6 pb-6">
        <h1 className="title">{t('title')}</h1>
        <p className="body soft">{t('practise')}</p>
        <LanguageChoice
          name="welcome.language"
          value={settings.language}
          onChange={(language) => change({ language })}
        />
        <p className="small soft">{t('beta')}</p>
      </div>
      <FootBar problem={error === undefined ? undefined : problem(error)}>
        <Button
          control={control('welcome.continue')}
          kind="chalk"
          label={t('next')}
          href="/welcome/privacy"
          className="w-full"
        />
      </FootBar>
    </>
  );
}
