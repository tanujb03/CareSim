'use client';
import { type AnswerOf, LIMITS } from '@caresim/contracts';
import { control } from '@caresim/copilot/review';
import { Button, OpenDialog, TextField } from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { of, useMe, useSend } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import { wrongFields } from '../door/form.ts';
import { useProblem } from '../language/problems.ts';
import { firstName, REVIEW } from './data.ts';

const REMEMBERED = 5;

type CommentDialogProps = {
  attemptId: string;
  trainee: string;
  /** Missing: about the whole visit. */
  turn: number | undefined;
  text: string;
  onText: (text: string) => void;
  onSaved: (evidence: AnswerOf<'review.comment'>) => void;
  onClose: () => void;
};

/** "Add a comment here" (screen Review). What this trainer wrote on other visits today can be used once more. */
export default function CommentDialog({
  attemptId,
  trainee,
  turn,
  text,
  onText,
  onSaved,
  onClose,
}: CommentDialogProps) {
  const t = useTranslations('review');
  const general = useTranslations('errors');
  const problem = useProblem();
  const send = useSend();
  const data = useQueryClient();
  // Only in memory, until they sign out: a phone may be shared.
  const mine = [...REVIEW, ...of(useMe()), 'written'];
  const written = data.getQueryData<string[]>(mine) ?? [];
  const name = firstName(trainee);
  const [tried, setTried] = useState(false);
  // The same words sent twice are one comment.
  const sent = useRef<{ id: string; text: string }>(undefined);
  const words = text.trim();
  const { run, busy, error, clear } = useAction(async () => {
    if (sent.current?.text !== words) sent.current = { id: newId(), text: words };
    const body = { ...sent.current, ...(turn === undefined ? {} : { turn }) };
    onSaved(await send('review.comment', { params: { id: attemptId }, body }));
    data.setQueryData(mine, [words, ...written.filter((one) => one !== words)].slice(0, REMEMBERED));
    data.setQueryDefaults(mine, { gcTime: Number.POSITIVE_INFINITY });
    onText('');
    onClose();
  });
  const tellsSecret = wrongFields(error).get('text') === 'tells_secret';
  const wrong = tellsSecret
    ? t('tellsSecret', { name })
    : tried && words === ''
      ? general('VALIDATION_FAILED')
      : undefined;
  return (
    <OpenDialog
      title={turn === undefined ? t('commentTitleAll') : t('commentTitle', { n: turn })}
      says={t('commentReads', { name })}
      onClose={onClose}
      acts={
        <>
          <Button
            control={control('review.commentSend')}
            label={t('commentSend')}
            onClick={() => {
              setTried(true);
              if (words !== '' && !busy) void run();
            }}
          />
          <Button control={control('review.commentKeep')} kind="text" label={t('commentKeep')} onClick={onClose} />
        </>
      }
    >
      <div className="grid gap-4" data-private="">
        <TextField
          control={control('review.commentText')}
          label={t('commentText')}
          rows={3}
          value={text}
          wrong={wrong}
          onChange={(typed) => {
            clear();
            onText(typed.slice(0, LIMITS.note));
          }}
        />
        {written.length > 0 && (
          <div>
            <h3 className="small soft">{t('before')}</h3>
            {written.map((one, i) => (
              <Button
                key={one}
                control={control('review.commentBefore', String(i))}
                kind="text"
                label={one}
                onClick={() => onText(one)}
              />
            ))}
          </div>
        )}
        {error !== undefined && !tellsSecret && <p role="alert">{problem(error)}</p>}
      </div>
    </OpenDialog>
  );
}
