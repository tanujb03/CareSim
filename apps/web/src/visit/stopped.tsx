'use client';
import { control } from '@caresim/copilot';
import { Button, DemoLabel, SirenIcon } from '@caresim/ui';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { FootBar } from '../shell/foot-bar.tsx';
import { useFocus } from './moments.ts';
import type { Attempt } from './visit.ts';
import { useWayOut } from './way-out.ts';

type StoppedProps = {
  attempt?: Attempt | undefined;
  /** They have just pressed "A real person needs help now". Then the number stays, however the visit ended. */
  isAsked?: boolean;
};

/**
 * The visit has stopped: a person needs real help, or words were used that hurt (screen Emergency, design 18). The
 * number to call is there before anything is known of the visit, and whatever goes wrong with it.
 */
export function Stopped({ attempt, isAsked = false }: StoppedProps) {
  const t = useTranslations('stop');
  const practice = useTranslations('practice');
  const trouble = useTranslations('trouble');
  const heading = useFocus();
  const way = useWayOut(attempt);
  const hasStopped = attempt?.status === 'stopped';
  const last = attempt?.turns.at(-1);
  // Only the words that hurt are kept, and nobody answers them.
  if (!isAsked && hasStopped && last?.text !== undefined && !last.reply)
    return (
      <Over
        way={
          <Button
            control={control('practice.home')}
            kind="chalk"
            className="w-full"
            label={way.label ?? trouble('home')}
            href={way.href}
          />
        }
      >
        <h1 ref={heading} tabIndex={-1} className="body">
          {t('abuse')}
        </h1>
        {attempt?.kind === 'assigned' && <p className="body">{t('trainerIsTold')}</p>}
      </Over>
    );
  return (
    <Over
      way={
        <Button
          control={control('practice.home')}
          kind="chalk"
          className="w-full"
          label={way.label ?? t('safe')}
          href={way.href}
        />
      }
    >
      <span className="visit-siren">
        <SirenIcon />
      </span>
      <h1 ref={heading} tabIndex={-1} className="sign">
        {practice('putAway')}
      </h1>
      <p className="body">{t('emergency')}</p>
      <div className="visit-call">
        <Button
          control={control('practice.call')}
          kind="final"
          className="w-full"
          label={practice('call')}
          href="tel:112"
        />
      </div>
      {/* A laptop may not be able to call. */}
      <p className="sign visit-call-large">{practice('call')}</p>
      <p className="body">{t('tell')}</p>
      <p className="meta" role="status">
        {hasStopped && t('hasStopped')}
      </p>
    </Over>
  );
}

function Over({ way, children }: { way: ReactNode; children: ReactNode }) {
  return (
    <div className="wall-soft flex min-h-dvh flex-col">
      <div className="grid max-w-[var(--width-text)] grow content-start gap-4 px-4 pt-8 pb-6">
        {children}
        <DemoLabel />
      </div>
      <FootBar>{way}</FootBar>
    </div>
  );
}
