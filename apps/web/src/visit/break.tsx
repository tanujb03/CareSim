'use client';
import { control } from '@caresim/copilot';
import { Button, DemoLabel } from '@caresim/ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import type { whoOf } from './scene.ts';

type BreakProps = {
  name: string;
  who: ReturnType<typeof whoOf>;
  /** Why something that was said is not saved yet. */
  told: ReactNode;
  onGoBack: () => void;
  onStop: () => void;
};

/** The screen PracticeBreak: never counts down, never asks why. S3-07 adds whom to talk to, and the page Emergency. */
export function Break({ name, who, told, onGoBack, onStop }: BreakProps) {
  const t = useTranslations('practice');
  const heading = useRef<HTMLHeadingElement>(null);
  const [isReal, setReal] = useState(false);
  useEffect(() => heading.current?.focus(), []);
  return (
    <>
      <div className="visit-veil" />
      <section className="visit-sheet">
        <h2 ref={heading} tabIndex={-1} className="title">
          {t('breakTitle')}
        </h2>
        <p className="body">{t('breakBody', { name })}</p>
        {told}
        <Button control={control('practice.goBack')} label={t('goBack', { who })} onClick={onGoBack} />
        <Button control={control('practice.stopToday')} kind="paper" label={t('stopToday')} onClick={onStop} />
        <Button
          control={control('practice.realPerson')}
          kind="text"
          label={t('realPerson')}
          expanded={isReal}
          className="visit-real"
          onClick={() => setReal(!isReal)}
        />
        <div role="status">{isReal && <RealEmergency />}</div>
        <DemoLabel />
      </section>
    </>
  );
}

/** Read and agreed before (design 18). The way out that nobody may lose. */
export function RealEmergency() {
  const t = useTranslations('practice');
  const stop = useTranslations('stop');
  return (
    <div className="grid gap-4">
      <p className="body">{stop('emergency')}</p>
      <Button control={control('practice.call')} kind="final" label={t('call')} href="tel:112" />
    </div>
  );
}
