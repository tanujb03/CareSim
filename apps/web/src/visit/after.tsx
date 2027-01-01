'use client';
import { usesTry } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { MOST_TURNS } from '@caresim/engine';
import { Room, warmthOf } from '@caresim/scene';
import { Button, DemoLabel, Waiting } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useMe } from '../api/data.ts';
import { useProblem } from '../language/problems.ts';
import { FootBar } from '../shell/foot-bar.tsx';
import { Waking } from '../shell/waking.tsx';
import { feedback, feedbackKey, isPreparing } from './feedback.ts';
import { HowItWent } from './how-it-went.tsx';
import { useFocus } from './moments.ts';
import { Said } from './said.tsx';
import { whoOf } from './scene.ts';
import type { Attempt } from './visit.ts';
import { useWayOut } from './way-out.ts';

// By itself: only this page needs it, and the visit is already big.
const Feedback = lazy(() => import('./feedback-page.tsx'));

/**
 * How the visit ended, how the trainee thinks it went, and the way on (screen VisitEnd). Nothing of the feedback is sent
 * before they have said so. Once it is there, the page with it takes the place of this one.
 */
export function After({ attempt }: { attempt: Attempt }) {
  const t = useTranslations('after');
  const heading = useFocus();
  const way = useWayOut(attempt);
  const [isReading, setReading] = useState(false);
  const problem = useProblem();
  const me = useMe();
  const data = useQueryClient();
  const { id, ending, endedAs, status, spokenTurns, language, scene, mood, cue, description } = attempt;
  // Its own words say how it ended, once they have come. Without an ending of its own it ended because somebody ended
  // it, or because every visit has an end.
  const isTheirs = endedAs === undefined && status !== 'abandoned' && spokenTurns < MOST_TURNS;
  // One that was given up, or that ended by itself, gets no feedback (design 5.3).
  const { data: answer, error } = useQuery({ ...feedback(me, id), enabled: status !== 'abandoned' });
  const mustRate = answer !== undefined && 'selfRatingNeeded' in answer;
  const given = answer !== undefined && !('selfRatingNeeded' in answer) ? answer : undefined;
  const isReady = given !== undefined && !isPreparing(given) && !given.nothingSaid;
  // First what they think. Where nothing is asked, or it cannot be known, nobody has to wait for it.
  const mayRead = given !== undefined || status === 'abandoned' || (answer === undefined && error !== null);
  // Whoever is reading the conversation is not interrupted. They are told, and go on when they like.
  if (given && isReady && !isReading)
    return (
      <Suspense fallback={<Waking />}>
        <Feedback attempt={attempt} feedback={given} />
      </Suspense>
    );
  const isCounted = attempt.kind === 'assigned' && attempt.mode === 'independent';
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
        {endedAs === 'poor' && <p className="body">{t('enough', { who: whoOf(attempt) })}</p>}
        <DemoLabel />
        {mustRate && (
          <HowItWent
            id={id}
            onSaved={(saved) => {
              data.setQueryData(feedbackKey(me, id), saved);
              // The button that was pressed is gone.
              heading.current?.focus();
            }}
            onKnown={() => data.invalidateQueries({ queryKey: feedbackKey(me, id) })}
          >
            {/* No bar at the foot here: it would lie over the one thing to do. */}
            <Button control={control('after.home')} kind="text" label={way.label ?? t('home')} href={way.href} />
          </HowItWent>
        )}
        <div className="grid max-w-[var(--width-text)] gap-4" role="status">
          {given?.selfRating && <p className="body">{t('saved')}</p>}
          {isPreparing(answer) && <Waiting what={t('reading')} howLong={t('howLong')} />}
          {isReady && <p className="body">{t('ready')}</p>}
          {given?.nothingSaid && <p className="body">{t('nothingSaid')}</p>}
          {isCounted && !usesTry(attempt) && <p className="body">{t('noTry')}</p>}
          {error && answer === undefined && <p className="body">{problem(error)}</p>}
        </div>
        {isReady && (
          <div className="max-w-[var(--width-text)]">
            <Button control={control('after.ready')} label={t('show')} onClick={() => setReading(false)} />
          </div>
        )}
        {mayRead && (
          <div className="max-w-[var(--width-text)]">
            <Button
              control={control('after.read')}
              kind="paper"
              label={t('read')}
              expanded={isReading}
              onClick={() => setReading(!isReading)}
            />
          </div>
        )}
        {mayRead && isReading && <Said attempt={attempt} />}
      </div>
      {!mustRate && (
        <FootBar>
          <Button
            control={control('after.home')}
            kind="chalk"
            className="w-full"
            label={way.label ?? t('home')}
            href={way.href}
          />
        </FootBar>
      )}
    </div>
  );
}
