'use client';
import { control } from '@caresim/copilot';
import { Button, SelectField } from '@caresim/ui';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { codeOf, useMe } from '../api/data.ts';
import { toFirstWrong, wrongFields } from '../door/form.ts';
import { SecretField } from '../door/secret-field.tsx';
import { useProblem } from '../language/problems.ts';
import { FootBar } from '../shell/foot-bar.tsx';
import { useClock, useStarted } from './started.ts';
import type { Reason, Standing, Visit } from './visit.ts';

const REASONS = ['battery', 'closed_tab', 'network', 'other'] as const satisfies readonly Reason[];

/**
 * A shut door, and what is going on behind it. Not one word of the visit (INV-07). `isNews`: the page has changed by
 * itself, and what had the focus is gone. So the heading takes it, and a screen reader says what happened.
 */
function Shut({ title, isNews, children }: { title: string; isNews: boolean; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (isNews) heading.current?.focus();
  }, [isNews]);
  return (
    <div className="grid max-w-[var(--width-text)] grow content-start gap-4 px-4 pt-8 pb-6">
      <div className="door">
        <span className="clay door-shut" />
      </div>
      <h1 ref={heading} tabIndex={-1} className="title">
        {title}
      </h1>
      {children}
    </div>
  );
}

export function InOtherTab({ isNews }: { isNews: boolean }) {
  const t = useTranslations('elsewhere');
  return (
    <Shut title={t('otherTab')} isNews={isNews}>
      <p className="body">{t('goOnThere')}</p>
    </Shut>
  );
}

type ElsewhereProps = { standing: Extract<Standing, { at: 'elsewhere' }>; visit: Visit; isNews: boolean };

/** The screen Elsewhere: the visit is on another device, or it was in a tab of this browser that is closed. */
export function Elsewhere({ standing: { startedAt, movedAt, sameBrowser = false }, visit, isNews }: ElsewhereProps) {
  const t = useTranslations('elsewhere');
  const problem = useProblem();
  const me = useMe();
  const clock = useClock();
  const started = useStarted();
  const form = useRef<HTMLFormElement>(null);
  const [reason, setReason] = useState<Reason>();
  const [secret, setSecret] = useState('');
  const [tried, setTried] = useState(false);
  const { run, busy, error, clear } = useAction(async () => {
    try {
      const why = sameBrowser ? 'closed_tab' : reason;
      if (why) await visit.move({ secret, reason: why });
    } catch (problem) {
      // After a connection that failed, the same press is enough.
      if (codeOf(problem) === 'BAD_CREDENTIALS') setSecret('');
      throw problem;
    }
  });
  useEffect(() => {
    if (error) toFirstWrong(form.current);
  }, [error]);

  const isPassword = me.secret === 'password';
  const general = useTranslations('errors');
  const security = useTranslations('security');
  const trouble = useTranslations('trouble');
  const wrong =
    codeOf(error) === 'BAD_CREDENTIALS'
      ? security(isPassword ? 'wrongPassword' : 'wrongPin')
      : wrongFields(error).has('secret') || (tried && !secret && !busy && error === undefined)
        ? general('VALIDATION_FAILED')
        : undefined;
  const title = movedAt ? t('moved', { time: clock(movedAt) }) : t(sameBrowser ? 'stillOpen' : 'title');
  const words = [...(sameBrowser ? [] : [t('fair')]), ...(startedAt ? [started(startedAt)] : [])].join(' ');
  // Only a trainee may move a visit. Whoever tries a scenario out begins again.
  if (!me.active?.roles.includes('trainee'))
    return (
      <Shut title={title} isNews={isNews}>
        <p className="body">{words}</p>
        <Button control={control('trouble.home')} label={trouble('home')} href="/" />
      </Shut>
    );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Drawn at once, so that the first field that is missing can be found and gets the focus.
    flushSync(() => {
      setTried(true);
      clear();
    });
    if (secret && (sameBrowser || reason)) void run();
    else toFirstWrong(form.current);
  };
  return (
    <form ref={form} className="flex grow flex-col" onSubmit={submit} aria-busy={busy} noValidate>
      <Shut title={title} isNews={isNews}>
        <p className="body">{words}</p>
        {!sameBrowser && (
          <SelectField
            control={control('elsewhere.reason')}
            label={t('why')}
            // None at first: a reason that nobody gave would mislead the trainer.
            options={[{ value: '', label: t('chooseReason') }, ...REASONS.map((value) => ({ value, label: t(value) }))]}
            wrong={tried && !reason ? general('VALIDATION_FAILED') : undefined}
            value={reason ?? ''}
            onChange={(value) => setReason(REASONS.find((one) => one === value))}
          />
        )}
        <SecretField
          name="elsewhere.secret"
          password={isPassword}
          forget={me.sharedPhone}
          label={t(isPassword ? 'password' : 'pin')}
          wrong={wrong}
          value={secret}
          onChange={setSecret}
        />
        {!sameBrowser && <p className="small soft">{t('seen')}</p>}
      </Shut>
      <FootBar problem={error === undefined || wrong ? undefined : problem(error)}>
        <Button
          control={control('elsewhere.move')}
          kind="chalk"
          type="submit"
          label={t(sameBrowser ? 'carryOn' : 'bring')}
          className="w-full"
        />
      </FootBar>
    </form>
  );
}
