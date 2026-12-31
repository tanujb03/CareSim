'use client';
import { type AnswerOf, LIMITS } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, TextField, TriangleAlertIcon, useControl } from '@caresim/ui';
import { type FormEvent, type ReactNode, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { codeOf, useSend } from '../api/data.ts';
import { toFirstWrong } from '../door/form.ts';
import { useProblem } from '../language/problems.ts';

const ANSWERS = [1, 2, 3, 4, 5] as const;
type Answer = (typeof ANSWERS)[number];

type HowItWentProps = {
  id: string;
  onSaved: (feedback: AnswerOf<'debrief.selfRate'>) => void;
  /** It was answered before, perhaps in another tab. Only the first answer counts. */
  onKnown: () => Promise<unknown>;
  /** Another way on, below the button. */
  children: ReactNode;
};

/** "How do you think it went?", before anything of the feedback is shown (screen VisitEnd, design 11.3). */
export function HowItWent({ id, onSaved, onKnown, children }: HowItWentProps) {
  const t = useTranslations('after');
  const general = useTranslations('errors');
  const problem = useProblem();
  const send = useSend();
  const name = useId();
  const form = useRef<HTMLFormElement>(null);
  // None at first: an answer that nobody gave would say something they do not think.
  const [answer, setAnswer] = useState<Answer>();
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const { run, busy, error, clear } = useAction(async (rating: Answer) => {
    const text = note.trim();
    try {
      const body = { answer: rating, ...(text === '' ? {} : { note: text }) };
      onSaved(await send('debrief.selfRate', { params: { id }, body }));
    } catch (failed) {
      if (codeOf(failed) !== 'INVALID_STATE') throw failed;
      await onKnown();
    }
  });
  const isMissing = tried && answer === undefined;
  const wrong = isMissing ? general('VALIDATION_FAILED') : undefined;
  const registered = useControl(control('after.rate'), {
    ...{ label: t('askShort'), kind: 'choice' },
    value: answer === undefined ? '' : t(`rating.r${answer}`),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    flushSync(() => {
      setTried(true);
      clear();
    });
    if (answer === undefined) toFirstWrong(form.current);
    else void run(answer);
  };
  return (
    <form ref={form} className="grid max-w-[var(--width-text)] gap-4" onSubmit={submit} aria-busy={busy} noValidate>
      <p className="body">{t('ask')}</p>
      <fieldset {...registered} className="how-it-went" aria-describedby={wrong && `${name}-wrong`}>
        <legend className="vh">{t('askShort')}</legend>
        {ANSWERS.map((one) => (
          <label key={one}>
            <input
              type="radio"
              name={name}
              value={one}
              checked={one === answer}
              aria-invalid={isMissing || undefined}
              onChange={() => setAnswer(one)}
            />
            {t(`rating.r${one}`)}
          </label>
        ))}
      </fieldset>
      {wrong && (
        <div className="field">
          <span className="wrong" id={`${name}-wrong`} role="alert">
            <TriangleAlertIcon />
            {wrong}
          </span>
        </div>
      )}
      <TextField
        control={control('after.why')}
        label={t('why')}
        rows={2}
        value={note}
        onChange={(typed) => setNote(typed.slice(0, LIMITS.note))}
      />
      {error !== undefined && (
        <p className="body" role="alert">
          {problem(error)}
        </p>
      )}
      <Button control={control('after.show')} type="submit" className="w-full" label={t('show')} />
      {children}
    </form>
  );
}
