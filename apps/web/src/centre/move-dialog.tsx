'use client';
import type { Batch, Person } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, OpenDialog, SelectField, Waiting } from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { call } from '../api/call.ts';
import { BATCHES, PEOPLE } from '../api/centre.ts';
import { SETTLES } from '../api/critical.ts';
import { ASK_AGAIN, useSend, willPass } from '../api/data.ts';
import { wrongFields } from '../door/form.ts';
import { useProblem } from '../language/problems.ts';
import { CannotMove, type Calls, leave, move, placesOf } from './move.ts';
import { firstName, moreButtonOf } from './person.ts';

type MoveDialogProps = {
  person: Person;
  known: readonly Batch[];
  onClose: () => void;
  onDone: (words: string) => void;
};

/** "Move to another batch" (screen People). Two calls: first into the new batch, then out of the old one. */
export default function MoveDialog({ person, known, onClose, onDone }: MoveDialogProps) {
  const t = useTranslations('people');
  const critical = useTranslations('critical');
  const problem = useProblem();
  const send = useSend();
  const data = useQueryClient();
  const { id } = person;
  const name = firstName(person.name);
  // As it was when the box opened: the list behind it changes while the move is on its way.
  const [{ learnsIn, others }] = useState(() => placesOf(person, known));
  const [from, setFrom] = useState(learnsIn.length === 1 ? learnsIn[0]?.id : undefined);
  const [to, setTo] = useState('');
  const [missing, setMissing] = useState<'from' | 'to'>();
  /** "both": they came into the new batch, and did not leave the old one. "stillBoth": nor at the next try. */
  const [end, setEnd] = useState<'both' | 'stillBoth' | 'notDone'>();
  const inBoth = end === 'both' || end === 'stillBoth';
  const [looking, setLooking] = useState(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const nameOf = (batchId: string | undefined) => others.find((one) => one.id === batchId)?.name ?? '';
  const again = () => {
    void data.invalidateQueries({ queryKey: PEOPLE });
    void data.invalidateQueries({ queryKey: BATCHES });
  };

  const calls: Calls = {
    load: async (batchId) => {
      const { rev, status, members } = await call('batches.get', { params: { id: batchId } });
      return { rev, status, memberIds: members.map((member) => member.id) };
    },
    save: (batchId, rev, memberIds) => send('batches.update', { params: { id: batchId }, body: { rev, memberIds } }),
    wait: async (why) => {
      setLooking(true);
      await new Promise((later) => setTimeout(later, why === 'away' ? ASK_AGAIN : SETTLES));
      return here.current;
    },
  };
  const { run, busy, error, clear } = useAction(async (what: 'move' | 'leave') => {
    if (what === 'move') {
      const first = learnsIn.length > 0 && from === undefined ? 'from' : to === '' ? 'to' : undefined;
      setMissing(first);
      if (first) return;
    }
    setEnd(what === 'leave' ? 'both' : undefined);
    try {
      const done =
        what === 'move'
          ? await move(id, { from, to }, calls)
          : (await leave(id, from ?? '', calls))
            ? 'moved'
            : 'stillBoth';
      if (done === 'moved') onDone(t('moved', { name, batch: nameOf(to) }));
      else setEnd(done);
    } finally {
      setLooking(false);
      again();
    }
  });
  const choose = (change: () => void) => {
    // What is on its way stays what the box shows, and what its buttons are about.
    if (busy) return;
    clear();
    setMissing(undefined);
    setEnd(undefined);
    change();
  };
  const close = () => {
    // Nobody waits for the answer any more, so the list has to tell.
    if (busy) again();
    onClose();
  };

  const areIn = [...new Set([...learnsIn.map((one) => one.name), ...(inBoth ? [nameOf(to)] : [])])];
  const options = (some: readonly Batch[]) => [
    { value: '', label: t('chooseBatch') },
    ...some.map((one) => ({ value: one.id, label: one.name })),
  ];
  const reasons = [...wrongFields(error).values()];
  const says =
    error === undefined
      ? undefined
      : error instanceof CannotMove
        ? t(`cannotMove.${error.why}`, { name, batch: nameOf(from) })
        : reasons.includes('not_a_trainee') || reasons.includes('removed')
          ? t('cannotMove.noTrainee', { name })
          : willPass(error) && !inBoth
            ? critical('notSent')
            : problem(error);
  return (
    <OpenDialog
      title={t('moveTitle', { name })}
      says={areIn.length === 0 ? t('inNoBatch') : t('inBatches', { batches: areIn.join(', ') })}
      returnTo={moreButtonOf(id)}
      onClose={close}
      acts={
        <>
          {inBoth ? (
            <Button
              control={control('people.leaveBatch', id)}
              label={t('takeOut', { batch: nameOf(from) })}
              onClick={() => void run('leave')}
            />
          ) : (
            <Button
              control={control('people.move', id)}
              label={t('moveNow', { name })}
              onClick={() => void run('move')}
            />
          )}
          <Button control={control('people.keepBatch')} kind="paper" label={t('keepRoles')} onClick={close} />
        </>
      }
    >
      {!inBoth && (
        <>
          {learnsIn.length > 1 && (
            <SelectField
              control={control('people.from')}
              label={t('leaves')}
              wrong={missing === 'from' ? t('chooseFirst') : undefined}
              options={options(learnsIn)}
              value={from ?? ''}
              onChange={(next) =>
                choose(() => {
                  setFrom(next || undefined);
                  if (next === to) setTo('');
                })
              }
            />
          )}
          <SelectField
            control={control('people.to')}
            label={learnsIn.length > 1 ? t('joins') : t('batch')}
            wrong={missing === 'to' ? t('chooseFirst') : undefined}
            options={options(others.filter((one) => one.id !== from))}
            value={to}
            onChange={(next) => choose(() => setTo(next))}
          />
          <p>{t('moveSays')}</p>
        </>
      )}
      <div role="alert" className="empty:hidden">
        {inBoth && <p>{t('inBoth', { name })}</p>}
        {(end === 'notDone' || end === 'stillBoth') && <p>{critical('notDone')}</p>}
        {says && <p>{says}</p>}
      </div>
      {busy && !looking && <Waiting work what={critical('working')} />}
      <div role="status" className="empty:hidden">
        {looking && <p>{critical('looking')}</p>}
      </div>
    </OpenDialog>
  );
}
