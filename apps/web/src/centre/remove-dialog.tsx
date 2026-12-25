'use client';
import type { Person } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, OpenDialog, SelectField } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { call } from '../api/call.ts';
import { BATCHES, PEOPLE, trainers } from '../api/centre.ts';
import { useCritical } from '../api/critical.ts';
import { codeOf, ME, useMe } from '../api/data.ts';
import { wrongFields } from '../door/form.ts';
import { firstName, moreButtonOf } from './person.ts';
import { StandingWords } from './standing.tsx';

/** The names of the batches that would be left alone, as the API says them. */
function batchesIn(details: unknown): string {
  const batches: unknown = typeof details === 'object' && details !== null ? Reflect.get(details, 'batches') : [];
  return Array.isArray(batches) ? batches.map(({ name }) => String(name)).join(', ') : '';
}

type RemoveDialogProps = { person: Person; onClose: () => void; onDone: (words: string) => void };

/** "Remove, and hand over their work" (screen People). */
export default function RemoveDialog({ person, onClose, onDone }: RemoveDialogProps) {
  const t = useTranslations('people');
  const data = useQueryClient();
  const { id } = person;
  const name = firstName(person.name);
  const trains = person.roles.includes('trainer');
  const me = useMe();
  const self = me.active?.id === id;
  const { data: known = [] } = useQuery({ ...trainers(me), enabled: trains });
  const others = known.filter((one) => one.id !== id && one.status === 'active');
  const [heir, setHeir] = useState('');

  const { press, standing, busy, clear } = useCritical('people.remove', {
    done: () => {
      void data.invalidateQueries({ queryKey: PEOPLE });
      void data.invalidateQueries({ queryKey: BATCHES });
      // These pages are not theirs any more.
      if (self) void data.invalidateQueries({ queryKey: ME.queryKey });
      onDone(t('removed', { name: person.name }));
    },
    look: async () => (await call('people.get', { params: { id } })).status === 'removed',
  });
  const close = () => {
    // Nobody waits for the answer any more, so the list has to tell.
    if (busy) void data.invalidateQueries({ queryKey: PEOPLE });
    onClose();
  };
  const error = standing.at === 'refused' ? standing.error : undefined;
  const alone = codeOf(error) === 'HAS_OPEN_WORK' ? batchesIn(error && Reflect.get(Object(error), 'details')) : '';
  const wrongHeir = alone
    ? t('heirFirst', { batches: alone })
    : wrongFields(error).has('handOverTo')
      ? t('heirWrong')
      : undefined;
  return (
    <OpenDialog
      title={t('removeTitle', { name: person.name })}
      says={t(self ? 'removeSelf' : 'removeSays')}
      returnTo={moreButtonOf(id)}
      onClose={close}
      acts={
        <>
          <Button
            control={control('people.remove', id)}
            kind="final"
            label={t('removeNow', { name })}
            onClick={(event) =>
              void press(event.nativeEvent, { params: { id }, body: heir ? { handOverTo: heir } : {} })
            }
          />
          <Button control={control('people.keep')} kind="paper" label={t('keep', { name })} onClick={close} />
        </>
      }
    >
      {trains && (
        <SelectField
          control={control('people.heir')}
          label={t('heir')}
          help={t('heirHelp')}
          wrong={wrongHeir}
          options={[{ value: '', label: t('heirNone') }, ...others.map((one) => ({ value: one.id, label: one.name }))]}
          value={heir}
          onChange={(next) => {
            clear();
            setHeir(next);
          }}
        />
      )}
      {!wrongHeir && (
        <StandingWords standing={standing} refused={codeOf(error) === 'LAST_MANAGER' ? t('lastManager') : undefined} />
      )}
    </OpenDialog>
  );
}
