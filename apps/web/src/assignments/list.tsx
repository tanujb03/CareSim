'use client';
import type { Assignment } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, type Column, Empty, PauseIcon, Table, Tabs, Tag } from '@caresim/ui';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { allBatches } from '../api/centre.ts';
import { useMe } from '../api/data.ts';
import { useDueDay } from '../language/day.ts';
import { Gate } from '../shell/gate.tsx';
import { assignments, isDone, progress } from './data.ts';

type Status = Assignment['status'];
const VIEWS = [
  ['open', 'open'],
  ['draft', 'drafts'],
  ['closed', 'closed'],
] as const;
/** A draft is gone on with where it was made. */
const pageOf = ({ id, status }: Assignment) =>
  status === 'draft' ? `/assignments/new?draft=${id}` : `/assignments/${id}`;

/** The screen Assignments. */
export default function List() {
  const t = useTranslations('assignments');
  const me = useMe();
  const router = useRouter();
  const [view, setView] = useState<Status>('open');
  const [chosen, setChosen] = useState<string>();
  const query = useQuery(assignments(me, view));
  const { data: batches = [] } = useQuery(allBatches(me));
  const day = useDueDay();
  const due = (one: Assignment) => {
    const { words, hasPassed } = day(one.due);
    return hasPassed ? t('was', { day: words }) : words;
  };
  const named = ({ title, paused }: Assignment) =>
    paused ? (
      <span className="flex flex-wrap items-center gap-2">
        {title} <Tag icon={PauseIcon}>{t('paused')}</Tag>
      </span>
    ) : (
      title
    );
  const columns: Column<Assignment>[] = [
    { id: 'visit', title: t('visit'), phone: 'name', cell: named },
    {
      ...{ id: 'batch', title: t('batch'), phone: 'visit' },
      cell: ({ batchId }) => batches.find(({ id }) => id === batchId)?.name,
    },
    {
      ...{ id: 'kind', title: t('kind'), phone: 'reason' },
      cell: ({ mode, supervised }) => t(supervised ? 'inClassToo' : mode),
    },
    { id: 'due', title: t('due'), phone: 'time', cell: due },
    ...(view === 'draft'
      ? []
      : [{ id: 'done', title: t('done'), phone: 'act' as const, cell: ({ id }: Assignment) => <Done id={id} /> }]),
  ];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="title wrap-anywhere">{t('title')}</h1>
        <Button control={control('assignments.new')} label={t('set')} href="/assignments/new" />
      </div>
      <Tabs
        label={t('title')}
        tabs={VIEWS.map(([id, name]) => ({ id, control: control('assignments.view', id), label: t(name) }))}
        value={view}
        onChange={(next) => setView(next as Status)}
      >
        <Gate query={query}>
          {(all) => {
            const one = all.find(({ id }) => id === chosen) ?? all[0];
            if (!one)
              return view === 'open' ? (
                <Empty object="book" title={t('none')}>
                  {t('told')}
                </Empty>
              ) : (
                <p className="pt-4">{t('noneHere')}</p>
              );
            return (
              <div className="grid gap-6 pt-4">
                <Table
                  label={t('title')}
                  columns={columns}
                  rows={all}
                  rowId={({ id }) => id}
                  rowName={({ title }) => title}
                  control={control('assignments.row')}
                  chosen={one.id}
                  onChoose={({ id }) => setChosen(id)}
                  onOpen={(row) => router.push(pageOf(row))}
                />
                <p>
                  <Button
                    control={control('assignments.openOne')}
                    kind="paper"
                    label={t('openOne')}
                    href={pageOf(one)}
                  />
                </p>
              </div>
            );
          }}
        </Gate>
      </Tabs>
    </>
  );
}

/** How many have finished, of all who have the visit. */
function Done({ id }: { id: string }) {
  const t = useTranslations('assignments');
  const { data } = useQuery(progress(useMe(), id));
  if (!data) return null;
  const count = data.filter(({ status }) => isDone(status)).length;
  return (
    <span className="how-many">
      <span aria-hidden="true">
        <i style={{ width: `${data.length ? (100 * count) / data.length : 0}%` }} />
      </span>
      {t('of', { count, total: data.length })}
    </span>
  );
}
