'use client';
import { control } from '@caresim/copilot';
import { MOST_TURNS } from '@caresim/engine';
import { Room, warmthOf } from '@caresim/scene';
import { Button, DemoLabel } from '@caresim/ui';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { FootBar } from '../shell/foot-bar.tsx';
import { useFocus } from './moments.ts';
import { Said } from './said.tsx';
import type { Attempt } from './visit.ts';

/** How the visit ended, and the way on (screen VisitEnd). S3-08 asks here how the trainee thinks it went. */
export function After({ attempt }: { attempt: Attempt }) {
  const t = useTranslations('after');
  const heading = useFocus();
  const [isReading, setReading] = useState(false);
  const { ending, endedAs, status, spokenTurns, language, scene, mood, cue, description } = attempt;
  // Its own words say how it ended, once they have come. Without an ending of its own it ended because somebody ended
  // it, or because every visit has an end.
  const isTheirs = endedAs === undefined && status !== 'abandoned' && spokenTurns < MOST_TURNS;
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="visit-after">
        <Room
          home={scene.room}
          warmth={warmthOf(mood)}
          cue={cue}
          turn="after"
          describe={description}
          lang={language}
          level="low"
          beside={false}
        />
      </div>
      <div className="wall-soft grid grow content-start gap-4 px-4 pt-6 pb-6">
        <h1 ref={heading} tabIndex={-1} className="title" lang={ending === undefined ? undefined : language}>
          {ending ?? t(isTheirs ? 'youEnded' : 'itEnds')}
        </h1>
        <DemoLabel />
        <div className="max-w-[var(--width-text)]">
          <Button
            control={control('after.read')}
            kind="paper"
            label={t('read')}
            expanded={isReading}
            onClick={() => setReading(!isReading)}
          />
        </div>
        {isReading && <Said attempt={attempt} />}
      </div>
      <FootBar>
        <Button control={control('after.home')} kind="chalk" className="w-full" label={t('home')} href="/" />
      </FootBar>
    </div>
  );
}
