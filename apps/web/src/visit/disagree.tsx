'use client';
import { type AnswerOf, type Debrief, LIMITS } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, Sheet, TextField } from '@caresim/ui';
import { type FormEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { codeOf, useSend } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import { toFirstWrong } from '../door/form.ts';
import { useProblem } from '../language/problems.ts';

type DisagreeProps = {
  attemptId: string;
  point: Debrief['points'][number];
  /** Of the visit, and so of the point. */
  language: string;
  /** Who trains them. Nobody on free practice. */
  names: string | undefined;
  /** The review is over: they can still read it, and nothing waits for it any more. */
  isReviewed: boolean;
  note: string;
  onNote: (note: string) => void;
  onSent: (feedback: AnswerOf<'debrief.disagree'>) => void;
  /** They disagreed before, perhaps in another tab. */
  onKnown: () => Promise<unknown>;
  onClose: () => void;
  /** Where the focus goes then. */
  returnTo: () => HTMLElement | null | undefined;
};

/** "You see it differently" (screen Disagree). One sentence is enough. It changes no result (INV-12). */
export function Disagree(props: DisagreeProps) {
  const { attemptId, point, language, names, isReviewed, note, onNote, onSent, onKnown, onClose, returnTo } = props;
  const t = useTranslations('disagree');
  const general = useTranslations('errors');
  const problem = useProblem();
  const send = useSend();
  const form = useRef<HTMLFormElement>(null);
  // The same words sent twice are the same disagreement. Other words are another one.
  const sent = useRef<{ id: string; note: string }>(undefined);
  const [tried, setTried] = useState(false);
  const words = note.trim();
  const { run, busy, error, clear } = useAction(async () => {
    if (sent.current?.note !== words) sent.current = { id: newId(), note: words };
    const body = { ...sent.current, about: { pointId: point.id } };
    try {
      onSent(await send('debrief.disagree', { params: { id: attemptId }, body }));
    } catch (failed) {
      if (codeOf(failed) !== 'INVALID_STATE') throw failed;
      await onKnown();
    }
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    flushSync(() => {
      setTried(true);
      clear();
    });
    if (words === '') toFirstWrong(form.current);
    else void run();
  };
  return (
    <Sheet open onClose={onClose} returnTo={returnTo} title={t('title')}>
      {/* No AI service may read along. The sheet lies outside the page that says so. */}
      <form ref={form} className="grid gap-4" onSubmit={submit} aria-busy={busy} noValidate data-private="">
        <p className="body">
          {t.rich('about', {
            title: point.title,
            turn: point.turn,
            b: (title) => <b lang={language}>{title}</b>,
          })}
        </p>
        <TextField
          control={control('disagree.why')}
          label={t('why')}
          rows={4}
          help={names === undefined ? t('readsIfShared') : t(isReviewed ? 'readsLater' : 'reads', { names })}
          value={note}
          wrong={tried && words === '' ? general('VALIDATION_FAILED') : undefined}
          onChange={(typed) => onNote(typed.slice(0, LIMITS.note))}
        />
        {error !== undefined && (
          <p className="body" role="alert">
            {problem(error)}
          </p>
        )}
        <Button
          control={control('disagree.send')}
          type="submit"
          className="w-full"
          label={names === undefined ? t('sendAlone') : t('send', { names })}
        />
        <Button control={control('disagree.keep')} kind="text" label={t('keep')} onClick={onClose} />
      </form>
    </Sheet>
  );
}
