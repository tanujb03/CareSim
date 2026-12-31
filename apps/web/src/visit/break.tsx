'use client';
import { control } from '@caresim/copilot';
import { Button, DemoLabel, Waiting } from '@caresim/ui';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { useFocus } from './moments.ts';
import { nameOf, whoOf } from './scene.ts';
import type { Attempt } from './visit.ts';

/** Everything he has done stays to be seen. Only what one can do is replaced by this. */
export function Sheet({ title, children }: { title: string; children: ReactNode }) {
  const heading = useFocus();
  return (
    <>
      <div className="visit-veil" />
      <section className="visit-sheet">
        <h2 ref={heading} tabIndex={-1} className="title">
          {title}
        </h2>
        {children}
        <DemoLabel />
      </section>
    </>
  );
}

type BreakProps = {
  attempt: Attempt;
  /** Why something that was said is not saved yet. */
  told: ReactNode;
  onGoBack: () => void;
  /** "Stop for today" was pressed, and the visit is just being told. */
  isLeaving: boolean;
  onStop: () => void;
  onHelp: () => void;
};

/** The screen PracticeBreak: never counts down, never asks why. */
export function Break({ attempt, told, isLeaving, onGoBack, onStop, onHelp }: BreakProps) {
  const t = useTranslations('practice');
  const working = useTranslations('critical')('working');
  const [trainer] = attempt.trainers ?? [];
  // Whoever tries a scenario out, or looks at the demo, has no trainer.
  const hasTrainer = attempt.kind !== 'preview' && attempt.kind !== 'demo';
  return (
    <Sheet title={t('breakTitle')}>
      <p className="body">{t('breakBody', { name: nameOf(attempt) })}</p>
      {told}
      <Button control={control('practice.goBack')} label={t('goBack', { who: whoOf(attempt) })} onClick={onGoBack} />
      <Button control={control('practice.stopToday')} kind="paper" label={t('stopToday')} onClick={onStop} />
      {isLeaving && <Waiting work what={working} />}
      <hr className="visit-line" />
      {hasTrainer && (
        <p className="body">
          <b>{t('upset')}</b> {trainer === undefined ? t('talkToTrainer') : t('talkTo', { name: trainer })}
        </p>
      )}
      <Button
        control={control('practice.realPerson')}
        kind="text"
        label={t('realPerson')}
        className="visit-real"
        onClick={onHelp}
      />
    </Sheet>
  );
}
