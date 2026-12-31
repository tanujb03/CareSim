'use client';
import { control } from '@caresim/copilot';
import { Button, DemoLabel } from '@caresim/ui';
import { type ReactNode, useEffect, useRef } from 'react';
import { useTranslations } from 'use-intl';
import { RealEmergency } from './break.tsx';
import { Said } from './said.tsx';
import type { Attempt } from './visit.ts';

/** A visit that is over has one way on. S3-07 puts VisitEnd and Emergency in its place. */
function Over({ children }: { children: ReactNode }) {
  const trouble = useTranslations('trouble');
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => page.current?.focus(), []);
  return (
    <div ref={page} tabIndex={-1} className="flex min-h-dvh flex-col">
      <div className="grow">{children}</div>
      <div className="grid gap-4 px-4 pb-6">
        <DemoLabel />
        <Button control={control('practice.home')} label={trouble('home')} href="/" />
      </div>
    </div>
  );
}

export function Ended({ attempt }: { attempt: Attempt }) {
  return (
    <Over>
      <Said attempt={attempt} />
    </Over>
  );
}

/** It stopped by itself: a real emergency, or words that hurt (design 18). */
export function Stopped({ attempt: { turns, kind } }: { attempt: Attempt }) {
  const t = useTranslations('stop');
  const practice = useTranslations('practice');
  // The words of a real emergency are not kept, and only the person who said them is told so.
  const isEmergency = turns.at(-1)?.wordsNotKept === true;
  return (
    <Over>
      <div className="grid max-w-[var(--width-text)] gap-4 px-4 pt-8 pb-6">
        {isEmergency ? (
          <>
            <h1 className="title">{practice('putAway')}</h1>
            <RealEmergency />
          </>
        ) : (
          <>
            <h1 className="body">{t('abuse')}</h1>
            {kind === 'assigned' && <p className="body">{t('trainerIsTold')}</p>}
          </>
        )}
      </div>
    </Over>
  );
}
