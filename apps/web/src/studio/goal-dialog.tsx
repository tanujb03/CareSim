'use client';
import { LIMITS } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button, OpenDialog, PickOne, SelectField, TextField } from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { useSend } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import { useProblem } from '../language/problems.ts';
import { useAims } from './aims.ts';
import { addGoal } from './edits.ts';
import { useStudio } from './frame.tsx';

const FROM = ['course', 'centre', 'write'] as const;
type GoalDialogProps = { returnTo: () => HTMLElement | null; onClose: () => void; onAdded: (id: string) => void };

/** "Add a goal" (screen StudioGoals): from the course, from the centre, or a new one for the centre. */
export default function GoalDialog({ returnTo, onClose, onAdded }: GoalDialogProps) {
  const t = useTranslations('studio.aims');
  const problem = useProblem();
  const send = useSend();
  const data = useQueryClient();
  const { content, change } = useStudio();
  const { centre, official } = useAims();
  const [from, setFrom] = useState<(typeof FROM)[number]>('course');
  const [which, setWhich] = useState('');
  const [text, setText] = useState('');
  const [isTried, setTried] = useState(false);
  // The same one if it is pressed again after a lost answer.
  const [id] = useState(newId);

  const isFree = (one: { id: string }) => !content.criteria.some((there) => there.id === one.id);
  const free = (from === 'course' ? official : centre).filter(isFree);
  const chosen = free.find((one) => one.id === which);
  const given = text.trim();
  const isWriting = from === 'write';
  const wrong = isWriting
    ? !given
      ? t('textNeeded')
      : [...given].length > LIMITS.goal
        ? t('textLong')
        : undefined
    : chosen
      ? undefined
      : t('whichNeeded');

  const add = useAction(async () => {
    setTried(true);
    if (wrong) return;
    if (isWriting) {
      await send('goals.create', { body: { id, text: { en: given }, criterionIds: [] } });
      await data.invalidateQueries({ queryKey: ['goals'] });
    }
    const added = isWriting ? id : which;
    change(addGoal(added, from === 'course' ? 'official' : 'centre'));
    onClose();
    onAdded(added);
  });
  return (
    <OpenDialog
      title={t('addTitle')}
      says={t('addSays')}
      returnTo={returnTo}
      onClose={onClose}
      acts={
        <>
          <Button control={control('studio.goal.do')} label={t('do')} onClick={() => void add.run()} />
          <Button control={control('studio.goal.leave')} kind="paper" label={t('leave')} onClick={onClose} />
        </>
      }
    >
      <PickOne
        control={control('studio.goal.from')}
        label={t('from')}
        options={FROM.map((one) => ({ value: one, label: t(one) }))}
        value={from}
        onChange={(next) => {
          setFrom(FROM.find((one) => one === next) ?? 'course');
          setTried(false);
        }}
      />
      {isWriting ? (
        <TextField
          control={control('studio.goal.text')}
          label={t('text')}
          help={t('textHelp')}
          autoComplete="off"
          value={text}
          wrong={isTried ? wrong : undefined}
          onChange={setText}
        />
      ) : from === 'centre' && centre.length === 0 ? (
        <p>{t('noneOwn')}</p>
      ) : (
        <SelectField
          control={control('studio.goal.which')}
          label={t('which')}
          options={[
            { value: '', label: t('choose') },
            ...free.map((one) => ({
              value: one.id,
              label: one.course ? `${one.text} (${one.course.version})` : one.text,
            })),
          ]}
          value={chosen ? which : ''}
          wrong={isTried ? wrong : undefined}
          onChange={setWhich}
        />
      )}
      <div role="alert" className="empty:hidden">
        {add.error !== undefined && <p>{problem(add.error)}</p>}
      </div>
    </OpenDialog>
  );
}
