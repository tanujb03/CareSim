'use client';
import { type Evidence, LIMITS } from '@caresim/contracts';
import { control } from '@caresim/copilot/review';
import { Button, Checkbox, OpenDialog, TextField } from '@caresim/ui';
import { type RefObject, useState } from 'react';
import { useTranslations } from 'use-intl';
import { call } from '../api/call.ts';
import { useCritical } from '../api/critical.ts';
import { useSend } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import { StandingWords } from '../centre/standing.tsx';
import { firstName, goalsOf } from './data.ts';
import { isBehind, useRefused } from './refused.ts';

type FinishDialogProps = {
  id: string;
  evidence: Evidence;
  note: string;
  onNote: (note: string) => void;
  /** The note as it was sent last. The page keeps it, so that the same words stay one note when this box opens again. */
  noted: RefObject<{ id: string; text: string } | undefined>;
  onDone: () => void;
  onBehind: () => void;
  onClose: () => void;
};

/** The screen ReviewDone: what the trainee does well, a note, and the end of the review (INV-10). */
export default function FinishDialog(props: FinishDialogProps) {
  const { id, evidence, note, onNote, noted, onDone, onBehind, onClose } = props;
  const t = useTranslations('review');
  const send = useSend();
  const name = firstName(evidence.visit.trainee.name);
  const refusedWords = useRefused(name);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const shown = goalsOf(evidence).filter(({ now }) => now?.result === 'shown' || now?.result === 'partly_shown');
  // Somebody may have changed a result since it was ticked.
  const strengths = chosen.filter((one) => shown.some(({ criterionId }) => criterionId === one));
  const words = note.trim();
  const { press, standing, busy } = useCritical('review.complete', {
    done: onDone,
    look: async () => (await call('review.get', { params: { id } })).visit.status === 'reviewed',
    // The note goes first, because nothing is added to a review that is over. The same words are one note.
    send: async (sent, confirm) => {
      if (words !== '') {
        if (noted.current?.text !== words) noted.current = { id: newId(), text: words };
        await send('review.comment', { params: { id }, body: noted.current });
      }
      return send('review.complete', sent, { confirm });
    },
  });
  const error = standing.at === 'refused' ? standing.error : undefined;
  const finish = async (click: Event) => {
    const end = await press(click, { params: { id }, body: { rev: evidence.rev, strengths: [...strengths] } });
    if (end.at === 'refused' && isBehind(end.error)) onBehind();
  };
  return (
    <OpenDialog
      title={t('well', { name })}
      says={shown.length > 0 ? t('wellSays', { name }) : t('wellNone')}
      onClose={onClose}
      acts={
        <>
          <Button
            control={control('finish.mark', id)}
            label={t('mark')}
            onClick={(event) => void (busy || finish(event.nativeEvent))}
          />
          <Button control={control('finish.later')} kind="text" label={t('notYet')} onClick={onClose} />
        </>
      }
    >
      <div className="grid gap-4">
        <div data-private="" className="grid gap-4 empty:hidden">
          {shown.map(({ criterionId, text }) => {
            const isOn = strengths.includes(criterionId);
            return (
              <Checkbox
                key={criterionId}
                control={control('finish.strength', criterionId)}
                label={text}
                on={isOn}
                disabledWhy={!isOn && strengths.length === LIMITS.strengths ? t('wellSays', { name }) : undefined}
                onChange={(on) =>
                  setChosen(on ? [...strengths, criterionId] : strengths.filter((one) => one !== criterionId))
                }
              />
            );
          })}
        </div>
        <div data-private="">
          <TextField
            control={control('finish.note')}
            label={t('note', { name })}
            rows={2}
            value={note}
            onChange={(typed) => onNote(typed.slice(0, LIMITS.note))}
          />
        </div>
        <StandingWords standing={standing} refused={refusedWords(error)} />
      </div>
    </OpenDialog>
  );
}
