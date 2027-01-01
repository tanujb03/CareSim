'use client';
import { type Assignment, dayInIndia } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, CheckIcon, CircleDotIcon, CircleIcon, type Column, Table, Tag } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../api/action.ts';
import { allBatches } from '../api/centre.ts';
import { useMe, useSend } from '../api/data.ts';
import { useDueDay } from '../language/day.ts';
import { useProblem } from '../language/problems.ts';
import { queue } from '../review/data.ts';
import { Gate } from '../shell/gate.tsx';
import { ASSIGNMENTS, assignment, isDone, progress } from './data.ts';
import { lineOf } from './values.ts';

const MoreDialog = lazy(() => import('./more-dialog.tsx'));

export type Where = {
  trainee: { id: string; name: string };
  status: 'not_started' | 'open' | 'done' | 'late' | 'reviewed';
  attemptIds: string[];
};
/** For everybody, for one person, or a new last day for one that was closed. */
export type Asked = { kind: 'all' | 'reopen' } | { kind: 'one'; trainee: Where['trainee'] };
const ICONS = { not_started: CircleIcon, open: CircleDotIcon, done: CheckIcon, late: CheckIcon, reviewed: CheckIcon };

/** The screen AssignmentProgress. S5-05 adds the class code. */
export default function OneVisit({ id }: { id: string }) {
  return <Gate query={useQuery(assignment(useMe(), id))}>{(one) => <Shown one={one} />}</Gate>;
}

function Shown({ one }: { one: Assignment }) {
  const t = useTranslations('assignments');
  const me = useMe();
  const data = useQueryClient();
  const send = useSend();
  const problem = useProblem();
  const day = useDueDay();
  const router = useRouter();
  const { id, status, due, exceptions = [], paused } = one;
  const query = useQuery(progress(me, id));
  const { data: batches = [] } = useQuery(allBatches(me));
  const batch = batches.find((some) => some.id === one.batchId)?.name ?? '';
  const { data: finished = [] } = useQuery(queue(me, 'all', one.batchId));
  /** Which finished visit to look at: one that still waits, or else any. The list has those that wait first. */
  const toReview = ({ attemptIds }: Where) =>
    finished.find(({ attemptId }) => attemptIds.includes(attemptId))?.attemptId;
  const [asked, setAsked] = useState<Asked>();
  // Nobody at first: choosing a person here opens nothing beside the list.
  const [chosen, setChosen] = useState<string | null>(null);
  const again = () => data.invalidateQueries({ queryKey: ASSIGNMENTS });
  // "Close it" and "Open again" take each other's place, and whoever pressed one by keyboard stays there.
  const pressed = useRef(false);
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    const other = status === 'closed' ? 'assignment.reopen' : 'assignment.close';
    document.querySelector<HTMLElement>(`[data-control="${other}"]`)?.focus();
  }, [status]);
  const close = useAction(async () => {
    const closed = await send('assignments.close', { params: { id } });
    pressed.current = true;
    data.setQueryData(assignment(me, id).queryKey, closed);
    await again();
  });

  const today = dayInIndia(new Date());
  const isOpen = status === 'open';
  const { within: lastDay, hasPassed } = day(due);
  /** Where somebody is. Whoever has not finished and is past their own last day is said to be. */
  const whereOf = ({ trainee, status: where }: Where) => {
    const own = exceptions.find(({ traineeId }) => traineeId === trainee.id)?.due;
    const last = own ?? due;
    const words = t(`status.${where}`);
    if (!isDone(where) && last < today) return t('overdue', { status: words, day: day(last).within });
    return own ? `${words}. ${t('hasUntil', { day: day(own).within })}` : words;
  };
  const columns: Column<Where>[] = [
    { id: 'trainee', title: t('trainee'), phone: 'name', cell: ({ trainee }) => trainee.name },
    {
      ...{ id: 'where', title: t('where'), phone: 'visit' },
      cell: (row) => (
        <Tag icon={ICONS[row.status]} tone={row.status === 'not_started' ? 'soft' : 'plain'}>
          {whereOf(row)}
        </Tag>
      ),
    },
    {
      ...{ id: 'actions', title: t('actions'), quiet: true, phone: 'act' },
      cell: (row) => {
        const { trainee, status: where } = row;
        const visit = toReview(row);
        return (
          <span className="flex flex-wrap justify-end gap-3">
            {visit && (
              <Button
                control={control('assignment.review', trainee.id)}
                kind="text"
                label={t('reviewOf', { name: trainee.name })}
                shown={t('review')}
                href={`/review/${visit}`}
              />
            )}
            {isOpen && !isDone(where) && (
              <Button
                control={control('assignment.giveMore', trainee.id)}
                kind="text"
                label={t('giveMoreTo', { name: trainee.name })}
                shown={t('giveMore')}
                onClick={() => setAsked({ kind: 'one', trainee })}
              />
            )}
          </span>
        );
      },
    },
  ];
  return (
    <>
      <p>
        <Button control={control('assignments.back')} kind="text" label={t('title')} href="/assignments" />
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="title">{t('named', { visit: one.title, batch })}</h1>
        <div className="flex flex-wrap gap-3">
          {isOpen && (
            <>
              <Button
                control={control('assignment.moreTime')}
                kind="paper"
                label={t('moreTime')}
                onClick={() => setAsked({ kind: 'all' })}
              />
              <Button
                control={control('assignment.close')}
                kind="paper"
                label={t('close')}
                onClick={() => void close.run()}
              />
            </>
          )}
          {status === 'closed' && (
            <Button
              control={control('assignment.reopen')}
              kind="paper"
              label={t('reopen')}
              onClick={() => setAsked({ kind: 'reopen' })}
            />
          )}
        </div>
      </div>
      {status !== 'draft' && <p>{t(lineOf(status, hasPassed), { day: lastDay })}</p>}
      {paused && <p>{t('pausedSays')}</p>}
      <div role="alert" className="empty:hidden">
        {close.error !== undefined && <p>{problem(close.error)}</p>}
      </div>
      <Gate query={query}>
        {(all) => {
          const count = (fits: (where: string) => boolean) => all.filter((row) => fits(row.status)).length;
          const numbers = [
            [count(isDone), t('countDone')],
            [count((where) => where === 'open'), t('countOpen')],
            [count((where) => where === 'not_started'), t('countNotStarted')],
          ] as const;
          return (
            <>
              <dl className="stats">
                {numbers.map(([n, words]) => (
                  <div key={words} className="stat">
                    <dt>{words}</dt>
                    <dd>{n}</dd>
                  </div>
                ))}
              </dl>
              {all.length === 0 ? (
                <p>{t('nobodyGets')}</p>
              ) : (
                <Table
                  label={t('where')}
                  columns={columns}
                  rows={all}
                  rowId={({ trainee }) => trainee.id}
                  rowName={({ trainee }) => trainee.name}
                  control={control('assignment.person')}
                  chosen={chosen}
                  onChoose={({ trainee }) => setChosen(trainee.id)}
                  onOpen={(row) => {
                    const visit = toReview(row);
                    if (visit) router.push(`/review/${visit}`);
                    else if (isOpen && !isDone(row.status)) setAsked({ kind: 'one', trainee: row.trainee });
                  }}
                />
              )}
            </>
          );
        }}
      </Gate>
      {asked && (
        <Suspense>
          <MoreDialog
            one={one}
            asked={asked}
            onClose={() => setAsked(undefined)}
            onDone={(changed) => {
              pressed.current = asked.kind === 'reopen';
              data.setQueryData(assignment(me, id).queryKey, changed);
              void again();
              setAsked(undefined);
            }}
          />
        </Suspense>
      )}
    </>
  );
}
