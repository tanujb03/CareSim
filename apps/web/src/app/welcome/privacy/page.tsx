'use client';
import { control } from '@caresim/copilot';
import { Button, ClockIcon, MessageSquareTextIcon, MicOffIcon, UserRoundCheckIcon, VideoOffIcon } from '@caresim/ui';
import type { ComponentType } from 'react';
import { useTranslations } from 'use-intl';
import { FootBar } from '../../../shell/foot-bar.tsx';

/** The screen Privacy. Information, not a consent: those are asked for one at a time, when first needed. */
export default function Page() {
  const t = useTranslations('privacy');
  const rows = (list: [ComponentType, string][]) => (
    <ul className="list">
      {list.map(([Icon, text]) => (
        <li key={text}>
          <Icon />
          <span>{text}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <div className="grid max-w-[var(--width-text)] grow content-start gap-4 px-4 pt-6 pb-6">
        <h1 className="title">{t('title')}</h1>
        {rows([
          [MessageSquareTextIcon, t('words')],
          [UserRoundCheckIcon, t('feedback')],
          [ClockIcon, t('times')],
        ])}
        <h2 className="heading">{t('never')}</h2>
        {rows([
          [MicOffIcon, t('voice')],
          [VideoOffIcon, t('video')],
        ])}
        <h2 className="heading">{t('helps')}</h2>
        <p className="body">{t('helpers')}</p>
        <p className="body">{t('sees')}</p>
        <p className="small soft">{t('deleted')}</p>
      </div>
      <FootBar>
        <Button
          control={control('privacy.understood')}
          kind="chalk"
          label={t('understood')}
          href="/visits"
          className="w-full"
        />
      </FootBar>
    </>
  );
}
