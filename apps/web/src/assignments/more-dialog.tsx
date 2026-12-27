'use client';
import { type Assignment, dayInIndia } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, DatePicker, OpenDialog, SelectField } from '@caresim/ui';
import { useState } from 'react';
import { useLocale, useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { call } from '../api/call.ts';
import { codeOf, useSend } from '../api/data.ts';
import { useDueDay } from '../language/day.ts';
import { useProblem } from '../language/problems.ts';
import type { Asked } from './one-visit.tsx';

type Exception = NonNullable<Assignment['exceptions']>[number];
type MoreDialogProps = {
  one: Assignment;
  asked: Asked;
  onClose: () => void;
  onDone: (changed: Assignment) => void;
};
/** The most that the contract allows is 20. More than ten more is no help to anybody. */
const MORE_TRIES = 10;
const MOST = 20;

/** More time, and for an independent visit more tries: for everybody, for one person, or to open it again. */
export default function MoreDialog({ one, asked, onClose, onDone }: MoreDialogProps) {
  const t = useTranslations('assignments');
  const locale = useLocale();
  const day = useDueDay();
  const send = useSend();
  const problem = useProblem();
  const trainee = asked.kind === 'one' ? asked.trainee : undefined;
  const own = one.exceptions?.find(({ traineeId }) => traineeId === trainee?.id);
  const today = dayInIndia(new Date());
  const now = { due: own?.due ?? one.due, limit: own?.limit ?? one.limit };
  const [due, setDue] = useState(later(now.due, today));
  const [limit, setLimit] = useState(now.limit);
  const [asksBack, setAsksBack] = useState(false);
  const { id } = one;

  /** Somebody else may have changed it since this page asked. What they gave to others stays. */
  async function update(change: (latest: Assignment) => { due?: string; limit?: number; exceptions?: Exception[] }) {
    let latest = one;
    for (;;) {
      try {
        return await send('assignments.update', { params: { id }, body: { rev: latest.rev, ...change(latest) } });
      } catch (error) {
        if (codeOf(error) !== 'EDIT_CONFLICT') throw error;
        latest = await call('assignments.get', { params: { id } });
      }
    }
  }
  const others = ({ exceptions = [] }: Assignment) => exceptions.filter(({ traineeId }) => traineeId !== trainee?.id);
  const save = useAction(async () => {
    if (asked.kind === 'reopen') return onDone(await send('assignments.reopen', { params: { id }, body: { due } }));
    const tries = limit === undefined ? {} : { limit };
    if (!trainee) return onDone(await update((latest) => ({ due: later(due, latest.due), ...tries })));
    onDone(
      await update((latest) => ({
        exceptions: [...others(latest), { traineeId: trainee.id, due: later(due, latest.due), ...tries }],
      })),
    );
  });
  const takeBack = useAction(async () => onDone(await update((latest) => ({ exceptions: others(latest) }))));

  const title =
    asked.kind === 'reopen' ? t('reopen') : trainee ? t('giveMoreTo', { name: trainee.name }) : t('moreTime');
  const error = save.error ?? takeBack.error;
  const returnTo = () =>
    document.querySelector<HTMLElement>(
      `[data-control="${trainee ? `assignment.giveMore.${trainee.id}` : `assignment.${asked.kind === 'reopen' ? 'reopen' : 'moreTime'}`}"]`,
    );
  const keep = <Button control={control('assignment.keep')} kind="paper" label={t('keep')} onClick={onClose} />;
  if (asksBack && trainee)
    return (
      <OpenDialog
        title={t('takeBack', { name: trainee.name })}
        says={t('takeBackAsk', { name: trainee.name, day: day(one.due).within })}
        returnTo={returnTo}
        onClose={onClose}
        acts={
          <>
            <Button
              control={control('assignment.takeBack')}
              label={t('takeBackYes')}
              onClick={() => void takeBack.run()}
            />
            {keep}
          </>
        }
      >
        <div role="alert" className="empty:hidden">
          {error !== undefined && <p>{problem(error)}</p>}
        </div>
      </OpenDialog>
    );
  const { within: until, hasPassed } = day(now.due);
  const says = trainee
    ? t('oneUntil', { name: trainee.name, day: until })
    : t(asked.kind !== 'reopen' ? 'allUntil' : hasPassed ? 'wasDue' : 'isDue', { day: until });
  const least = one.limit ?? 1;
  return (
    <OpenDialog
      title={title}
      says={says}
      returnTo={returnTo}
      onClose={onClose}
      acts={
        <>
          <Button
            control={control(asked.kind === 'reopen' ? 'assignment.saveReopen' : 'assignment.saveMore')}
            label={asked.kind === 'reopen' ? t('reopen') : t('save')}
            onClick={() => void save.run()}
          />
          {keep}
        </>
      }
    >
      <DatePicker
        control={control('assignment.lastDay')}
        label={t('lastDay')}
        value={due}
        earliest={later(one.due, today)}
        locale={locale}
        onChange={setDue}
      />
      {asked.kind !== 'reopen' && limit !== undefined && (
        <SelectField
          control={control('assignment.tries')}
          label={t('tries')}
          options={Array.from({ length: Math.min(MORE_TRIES, MOST - least) + 1 }, (_, i) => String(least + i)).map(
            (value) => ({ value, label: value }),
          )}
          value={String(limit)}
          onChange={(next) => setLimit(Number(next))}
        />
      )}
      {own && trainee && (
        <Button
          control={control('assignment.askTakeBack')}
          kind="text"
          label={t('takeBack', { name: trainee.name })}
          onClick={() => setAsksBack(true)}
        />
      )}
      <div role="alert" className="empty:hidden">
        {error !== undefined && <p>{problem(error)}</p>}
      </div>
    </OpenDialog>
  );
}

const later = (a: string, b: string) => (a > b ? a : b);
