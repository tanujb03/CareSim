'use client';
import type { Goal } from '@caresim/contracts';
import { LIMITS } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button, OpenDialog, TextField } from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { call } from '../api/call.ts';
import { useMe, useSend } from '../api/data.ts';
import { newId } from '../api/new-id.ts';
import { ClashChoice } from '../centre/clash.tsx';
import { type Draft, type Saved, saveDraft } from '../centre/drafts.ts';
import { useProblem } from '../language/problems.ts';
import { goals } from './data.ts';

type Values = { words: string };
const savedOf = ({ rev, text }: Goal): Saved<Values> => ({ rev, values: { words: text.en ?? '' } });

type GoalFormProps = {
  /** Nothing: a new one. */
  goal: Goal | undefined;
  returnTo: () => HTMLElement | null;
  onClose: () => void;
  onDone: (said: string) => void;
};

/** "Add a goal" and "Change" on the screen Coverage: the words of a goal that belongs to the centre and not to a course. */
export default function GoalForm({ goal, returnTo, onClose, onDone }: GoalFormProps) {
  const t = useTranslations('coverage');
  const problem = useProblem();
  const [send, data, me] = [useSend(), useQueryClient(), useMe()];
  const [draft, setDraft] = useState<Draft<Values>>(() => {
    const base = goal ? savedOf(goal) : { rev: 0, values: { words: '' } };
    return { base, values: base.values };
  });
  const [wrong, setWrong] = useState<string>();
  // The same one if it is pressed again after a lost answer.
  const [id] = useState(newId);
  const { words } = draft.values;
  /** Its words in every language, as the API last had them: somebody else may have changed those meanwhile. */
  const all = useRef(goal?.text);

  const save = useAction(async () => {
    const given = words.trim();
    const why = !given ? t('textNeeded') : [...given].length > LIMITS.goal ? t('textLong') : undefined;
    setWrong(why);
    if (why) return;
    const again = () => data.invalidateQueries({ queryKey: ['goals'] });
    if (!goal) {
      await send('goals.create', { body: { id, text: { en: given }, criterionIds: [] } });
      await again();
      return onDone(t('added', { name: given }));
    }
    if (given === draft.base.values.words && !draft.clash) return onClose();
    const params = { id: goal.id };
    const end = await saveDraft(
      { ...draft, values: { words: given } },
      {
        send: async (rev) =>
          savedOf(await send('goals.update', { params, body: { rev, text: { ...all.current, en: given } } })),
        load: async () => {
          const { items } = await call('goals.list', {});
          const now = items.find((one) => one.id === goal.id) ?? goal;
          all.current = now.text;
          return savedOf(now);
        },
      },
    );
    if ('chooseFirst' in end) return setDraft(end.chooseFirst);
    await data.invalidateQueries(goals(me));
    onDone(t('changed', { name: end.saved.values.words }));
  });
  const change = (next: string) => {
    save.clear();
    setWrong(undefined);
    setDraft((now) => ({ ...now, values: { words: next } }));
  };
  return (
    <OpenDialog
      title={t(goal ? 'changeTitle' : 'add')}
      says={t(goal ? 'changeSays' : 'addSays')}
      returnTo={returnTo}
      onClose={onClose}
      acts={
        <>
          <Button
            control={goal ? control('coverage.save', goal.id) : control('coverage.make')}
            label={t(goal ? 'save' : 'do')}
            onClick={() => void save.run()}
          />
          <Button control={control('coverage.leave')} kind="paper" label={t('leave')} onClick={onClose} />
        </>
      }
    >
      <TextField
        control={control('coverage.text')}
        label={t('text')}
        help={t('textHelp')}
        autoComplete="off"
        value={words}
        wrong={wrong}
        onChange={change}
      />
      <ClashChoice
        name="coverage.settle"
        draft={draft}
        label={() => t('text')}
        words={(_, value) => value}
        onChoose={({ words: next }) => next !== undefined && change(next)}
      />
      <div role="alert" className="empty:hidden">
        {save.error !== undefined && <p>{problem(save.error)}</p>}
      </div>
    </OpenDialog>
  );
}
