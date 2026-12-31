'use client';
import { usesTry } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, Waiting } from '@caresim/ui';
import { useRouter } from 'next/navigation';
import { type MouseEvent, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useCritical } from '../api/critical.ts';
import { StandingWords } from '../centre/standing.tsx';
import { Sheet } from './break.tsx';
import { nameOf, whoOf } from './scene.ts';
import { type Here, isOver, type Visit } from './visit.ts';
import { useWayOut } from './way-out.ts';

type LeaveProps = {
  now: Here;
  visit: Visit;
  /** They keep their place, and the visit is just being told. */
  isLeaving: boolean;
  onKeep: () => void;
  onGoBack: () => void;
  /** Finished by the person's own press. */
  onFinished: () => void;
};

/** "Leave the visit?" (screen Leave). Finishing and giving up need a person's own press (INV-10). */
export function Leave({ now, visit, isLeaving, onKeep, onGoBack, onFinished }: LeaveProps) {
  const { attempt, saying } = now;
  const t = useTranslations('leave');
  const practice = useTranslations('practice');
  const router = useRouter();
  const way = useWayOut(attempt);
  const who = whoOf(attempt);
  const isEnded = () => {
    const at = visit.now();
    return at.at === 'here' && isOver(at.attempt);
  };
  const look = () => visit.askIfOver();
  // Whoever goes back, or keeps their place, has changed their mind: a press from before counts for nothing then.
  const isWanted = useRef(true);
  useEffect(() => {
    isWanted.current = true;
    return () => {
      isWanted.current = false;
    };
  }, []);
  const end = (route: 'attempts.finish' | 'attempts.abandon') => async (_: unknown, code: string) =>
    isWanted.current ? visit.end(route, code) : undefined;
  const finish = useCritical('attempts.finish', {
    ...{ look, send: end('attempts.finish') },
    done: () => void (isEnded() && onFinished()),
  });
  const giveUp = useCritical('attempts.abandon', {
    ...{ look, send: end('attempts.abandon') },
    done: () => void (isEnded() && router.push(way.href)),
  });
  const [isWaiting, setWaiting] = useState(false);
  const isBusy = isLeaving || isWaiting || finish.busy || giveUp.busy;
  const sends = { params: { id: attempt.id } };

  /** What was just said, and what he is about to say, belong to the visit. So both wait for it. */
  const onEnd = async ({ nativeEvent }: MouseEvent, chosen: typeof finish | typeof giveUp) => {
    if (isBusy) return;
    finish.clear();
    giveUp.clear();
    const knew = saying?.trouble !== undefined;
    setWaiting(true);
    await visit.quiet();
    if (!isWanted.current) return;
    setWaiting(false);
    const at = visit.now();
    // Something is in his way now, and the page has just said what would be lost. Then they decide again.
    if (at.at !== 'here' || isOver(at.attempt) || (!knew && at.saying?.trouble)) return;
    void chosen.press(nativeEvent, sends);
  };
  const onKeepIt = () => {
    if (isLeaving) return;
    isWanted.current = false;
    onKeep();
  };
  const back = () => {
    if (!isLeaving) onGoBack();
  };

  const latest = useRef(back);
  latest.current = back;
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key === 'Escape') latest.current();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  const goBack = (
    <Button control={control('leave.goBack')} kind="paper" label={practice('goBack', { who })} onClick={back} />
  );
  // Nothing has happened yet, so there is nothing to finish and nothing to give up.
  const isUntouched = attempt.n === 0 && saying === undefined;
  return (
    <Sheet title={t('title', { name: nameOf(attempt) })}>
      <p className="body">{t('body')}</p>
      {saying?.trouble && saying.said.text !== undefined && <p className="body">{t('unsaved')}</p>}
      <Button control={control('leave.keep')} label={t(isUntouched ? 'only' : 'keep')} onClick={onKeepIt} />
      {goBack}
      {!isUntouched && (
        <>
          <Button
            control={control('leave.finish', attempt.id)}
            kind="paper"
            label={t('finish')}
            onClick={(event) => void onEnd(event, finish)}
          />
          <Button
            control={control('leave.giveUp', attempt.id)}
            kind="text"
            label={t('giveUp')}
            className="visit-real"
            onClick={(event) => void onEnd(event, giveUp)}
          />
          {usesTry(attempt) && <p className="meta">{t('usesTry', { who })}</p>}
          <StandingWords standing={finish.standing} />
          <StandingWords standing={giveUp.standing} />
        </>
      )}
      {(isWaiting || isLeaving) && <Working />}
    </Sheet>
  );
}

/** Something was pressed, and it takes a moment. */
function Working() {
  return <Waiting work what={useTranslations('critical')('working')} />;
}
