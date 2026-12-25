'use client';
import type { CentreRole, Person } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, Checkbox, OpenDialog } from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { call } from '../api/call.ts';
import { PEOPLE } from '../api/centre.ts';
import { useCritical } from '../api/critical.ts';
import { codeOf, ME } from '../api/data.ts';
import { wrongFields } from '../door/form.ts';
import { ClashChoice } from './clash.tsx';
import { type Draft, meet, type Saved, same } from './drafts.ts';
import { firstName, moreButtonOf, useRoles } from './person.ts';
import { StandingWords } from './standing.tsx';

const ROLES: readonly CentreRole[] = ['trainee', 'trainer', 'reviewer', 'manager', 'supervisor', 'assessor'];
type Values = { roles: CentreRole[] };
const saved = ({ rev, roles }: Person): Saved<Values> => ({ rev, values: { roles } });

type RolesDialogProps = { person: Person; onClose: () => void; onDone: (words: string) => void };

/** "Change what they do" (screen People). */
export default function RolesDialog({ person, onClose, onDone }: RolesDialogProps) {
  const t = useTranslations('people');
  const role = useTranslations('roles');
  const rolesOf = useRoles();
  const data = useQueryClient();
  const { id } = person;
  const name = firstName(person.name);
  const [draft, setDraft] = useState<Draft<Values>>({ base: saved(person), values: { roles: person.roles } });
  const [none, setNone] = useState(false);
  const { roles } = draft.values;

  const { press, standing, busy, clear } = useCritical('people.setRoles', {
    done: () => {
      void data.invalidateQueries({ queryKey: PEOPLE });
      // It may have been this person's own role.
      void data.invalidateQueries({ queryKey: ME.queryKey });
      onDone(t('rolesChanged', { name, roles: rolesOf(roles) }));
    },
    look: async ({ body }) => same((await call('people.get', { params: { id } })).roles, body.roles),
  });
  const close = () => {
    // Nobody waits for the answer any more, so the list has to tell.
    if (busy) void data.invalidateQueries({ queryKey: PEOPLE });
    onClose();
  };
  const choose = (next: CentreRole[]) => {
    clear();
    setNone(false);
    setDraft((now) => ({ ...now, values: { roles: next } }));
  };
  const change = async (click: Event) => {
    if (roles.length === 0) return setNone(true);
    if (same(roles, draft.base.values.roles)) return onClose();
    const end = await press(click, { params: { id }, body: { rev: draft.base.rev, roles } });
    if (end.at !== 'refused' || codeOf(end.error) !== 'EDIT_CONFLICT') return;
    // Somebody else was first. What they made of it is shown beside this. If it cannot be read now, the words say that
    // somebody was first, and the next press tries again.
    const now = await call('people.get', { params: { id } }).catch(() => undefined);
    if (now) setDraft((mine) => meet(mine, saved(now), end.error));
  };

  const error = standing.at === 'refused' ? standing.error : undefined;
  const code = codeOf(error);
  const problem = wrongFields(error).get('roles');
  const refused =
    code === 'LAST_MANAGER'
      ? t('lastManager')
      : problem === 'staff_need_an_email'
        ? t('needsEmail', { name })
        : problem === 'only_trainer_of_a_batch'
          ? t('onlyTrainer', { name })
          : problem === 'in_two_centres'
            ? t('roleRefused', { name })
            : undefined;

  return (
    <OpenDialog
      title={t('rolesTitle', { name })}
      says={t('rolesSays')}
      returnTo={moreButtonOf(id)}
      onClose={close}
      acts={
        <>
          <Button
            control={control('people.setRoles', id)}
            label={t('setRoles', { name })}
            onClick={(event) => void change(event.nativeEvent)}
          />
          <Button control={control('people.keepRoles')} kind="paper" label={t('keepRoles')} onClick={close} />
        </>
      }
    >
      <fieldset className="field">
        <legend className="vh">{t('does')}</legend>
        {ROLES.map((one) => (
          <Checkbox
            key={one}
            control={control('people.role', one)}
            label={role(one)}
            on={roles.includes(one)}
            onChange={(on) => choose(on ? [...roles, one] : roles.filter((other) => other !== one))}
          />
        ))}
      </fieldset>
      <ClashChoice
        name="people.settle"
        draft={draft}
        label={() => t('does')}
        words={(_, value) => rolesOf(value)}
        onChoose={({ roles: next }) => next && choose(next)}
      />
      <div role="alert" className="empty:hidden">
        {none && <p>{t('oneRole')}</p>}
      </div>
      <StandingWords standing={standing} refused={refused} />
    </OpenDialog>
  );
}
