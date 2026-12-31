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

type LeaveProps = {
  now: Here;
  visit: Visit;
  onKeep: () => void;
  onGoBack: () => void;
  /** Finished by the person's own press. */
  onFinished: () => void;
};

/** "Leave the visit?" (screen Leave). Finishing and giving up need a person's own press (INV-10). */
export function Leave({ now, visit, onKeep, onGoBack, onFinished }: LeaveProps) {
  const { attempt, saying } = now;
  const t = useTranslations('leave');
  const practice = useTranslations('practice');
  const router = useRouter();
  const who = whoOf(attempt);
  const isEnded = () => {
    const at = visit.now();
    return at.at === 'here' && isOver(at.attempt);
  };
  const look = () => visit.askIfOver();
  const finish = useCritical('attempts.finish', {
    ...{ look, send: (_, code) => visit.end('attempts.finish', code) },
    done: () => void (isEnded() && onFinished()),
  });
  const giveUp = useCritical('attempts.abandon', {
    ...{ look, send: (_, code) => visit.end('attempts.abandon', code) },
    done: () => void (isEnded() && router.push('/')),
  });
  const [isWaiting, setWaiting] = useState(false);
  const isBusy = isWaiting || finish.busy || giveUp.busy;
  const sends = { params: { id: attempt.id } };

  /** What he is about to say belongs to the visit, so this waits for it. */
  const onFinish = async ({ nativeEvent }: MouseEvent) => {
    if (isBusy) return;
    const knew = saying?.trouble !== undefined;
    setWaiting(true);
    await visit.quiet();
    setWaiting(false);
    const at = visit.now();
    // Something is in his way now, and the page has just said what would be lost. Then they decide again.
    if (at.at !== 'here' || isOver(at.attempt) || (!knew && at.saying?.trouble)) return;
    giveUp.clear();
    void finish.press(nativeEvent, sends);
  };
  const onGiveUp = ({ nativeEvent }: MouseEvent) => {
    if (isBusy) return;
    finish.clear();
    void giveUp.press(nativeEvent, sends);
  };

  const latest = useRef(onGoBack);
  latest.current = onGoBack;
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key === 'Escape') latest.current();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  const goBack = (
    <Button control={control('leave.goBack')} kind="paper" label={practice('goBack', { who })} onClick={onGoBack} />
  );
  // Nothing has happened yet, so there is nothing to finish and nothing to give up.
  const isUntouched = attempt.n === 0 && saying === undefined;
  return (
    <Sheet title={t('title', { name: nameOf(attempt) })}>
      <p className="body">{t('body')}</p>
      {saying?.trouble && saying.said.text !== undefined && <p className="body">{t('unsaved')}</p>}
      <Button control={control('leave.keep')} label={t(isUntouched ? 'only' : 'keep')} onClick={onKeep} />
      {goBack}
      {!isUntouched && (
        <>
          <Button
            control={control('leave.finish', attempt.id)}
            kind="paper"
            label={t('finish')}
            onClick={(event) => void onFinish(event)}
          />
          <Button
            control={control('leave.giveUp', attempt.id)}
            kind="text"
            label={t('giveUp')}
            className="visit-real"
            onClick={onGiveUp}
          />
          {usesTry(attempt) && <p className="meta">{t('usesTry', { who })}</p>}
          {isWaiting && <WaitingForHim />}
          <StandingWords standing={finish.standing} />
          <StandingWords standing={giveUp.standing} />
        </>
      )}
    </Sheet>
  );
}

function WaitingForHim() {
  return <Waiting work what={useTranslations('critical')('working')} />;
}
