'use client';
import type { Person } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, OpenDialog, TextField } from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { call } from '../api/call.ts';
import { BATCHES, PEOPLE } from '../api/centre.ts';
import { ME, useMe, useSend } from '../api/data.ts';
import { useProblem } from '../language/problems.ts';
import { ClashChoice } from './clash.tsx';
import { type Draft, type Saved, saveDraft } from './drafts.ts';
import { cleanName, type NameProblem, nameProblem } from './lines.ts';
import { firstName, moreButtonOf } from './person.ts';

type Values = { name: string };
const savedOf = ({ rev, name }: Person): Saved<Values> => ({ rev, values: { name } });

type RenameDialogProps = { person: Person; onClose: () => void; onDone: (words: string) => void };

/** "Correct the name" (screen People). AI services get no names, so everything in it is closed to the Copilot. */
export default function RenameDialog({ person, onClose, onDone }: RenameDialogProps) {
  const t = useTranslations('people');
  const problem = useProblem();
  const send = useSend();
  const data = useQueryClient();
  const me = useMe();
  const { id } = person;
  const [draft, setDraft] = useState<Draft<Values>>({ base: savedOf(person), values: { name: person.name } });
  const [wrong, setWrong] = useState<NameProblem>();
  const { name } = draft.values;

  const save = useAction(async () => {
    const given = cleanName(name);
    const why = nameProblem(given);
    setWrong(why);
    if (why) return;
    // Nothing to save. After a choice between two names it is still said which one it is.
    if (given === draft.base.values.name && !draft.clash) return onClose();
    const end = await saveDraft(
      { ...draft, values: { name: given } },
      {
        send: async (rev, changes) =>
          savedOf(await send('people.rename', { params: { id }, body: { rev, name: given, ...changes } })),
        load: async () => savedOf(await call('people.get', { params: { id } })),
      },
    );
    if ('chooseFirst' in end) return setDraft(end.chooseFirst);
    // The names of trainers stand in the batches too, and this may be the person who is signed in.
    for (const queryKey of [PEOPLE, BATCHES, ...(me.active?.id === id ? [ME.queryKey] : [])])
      void data.invalidateQueries({ queryKey });
    onDone(t('renamed', { name: end.saved.values.name }));
  });
  const change = (next: string) => {
    save.clear();
    setWrong(undefined);
    setDraft((now) => ({ ...now, values: { name: next } }));
  };
  const words: Record<NameProblem, string> = {
    notAName: t('noName'),
    digits: t('nameDigits'),
    emailAsName: t('nameEmail'),
    tooLong: t('nameLong'),
  };
  return (
    <OpenDialog
      title={t('renameTitle', { name: firstName(person.name) })}
      says={t('renameSays')}
      returnTo={moreButtonOf(id)}
      onClose={onClose}
      acts={
        <>
          <Button control={control('people.rename', id)} label={t('save')} onClick={() => void save.run()} />
          <Button control={control('people.keepName')} kind="paper" label={t('keepRoles')} onClick={onClose} />
        </>
      }
    >
      <TextField
        control={control('people.name')}
        label={t('name')}
        autoComplete="off"
        wrong={wrong && words[wrong]}
        value={name}
        onChange={change}
      />
      <ClashChoice
        name="people.settleName"
        draft={draft}
        label={() => t('name')}
        words={(_, value) => value}
        onChoose={({ name: next }) => next !== undefined && change(next)}
      />
      <div role="alert" className="empty:hidden">
        {save.error !== undefined && <p>{problem(save.error)}</p>}
      </div>
    </OpenDialog>
  );
}
