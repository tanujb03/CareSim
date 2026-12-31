'use client';
import { control } from '@caresim/copilot/review';
import {
  Button,
  CheckIcon,
  CircleHelpIcon,
  CircleIcon,
  ClockIcon,
  type Column,
  Empty,
  EyeOffIcon,
  FlagIcon,
  SelectField,
  Table,
  Tabs,
  Tag,
  TriangleAlertIcon,
} from '@caresim/ui';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { batches } from '../api/centre.ts';
import { useMe } from '../api/data.ts';
import { Gate } from '../shell/gate.tsx';
import { type From, firstName, fromOf, type Line, queue, type Show, withFrom } from './data.ts';

const VIEWS = ['waiting', 'reviewed', 'all'] as const;
const FLAGS = {
  safety: TriangleAlertIcon,
  disagreement: FlagIcon,
  uncertain: CircleHelpIcon,
  scoresFirst: EyeOffIcon,
  scoresDiffer: CircleHelpIcon,
  notOpened: CircleIcon,
  oldest: ClockIcon,
  reviewed: CheckIcon,
} as const;
/** The first reason to look at a visit. The API sends them in this order. */
export function whyOf({ flags, scoresFirst, isReviewed }: Line): keyof typeof FLAGS {
  const first = (['safety', 'disagreement', 'uncertain'] as const).find((flag) => flags.includes(flag));
  if (isReviewed) return first === 'disagreement' ? first : 'reviewed';
  return first ?? (scoresFirst ? 'scoresFirst' : 'oldest');
}

export function Why({ why }: { why: keyof typeof FLAGS }) {
  const t = useTranslations('review.flag');
  const tone = why === 'safety' ? 'safety' : why === 'oldest' || why === 'reviewed' ? 'soft' : 'plain';
  return (
    <Tag icon={FLAGS[why]} tone={tone}>
      {t(why)}
    </Tag>
  );
}

/** "2 days", "5 h": how long somebody has waited already. */
function useWaited(): (since: string) => string {
  const t = useTranslations('review');
  return (since) => {
    const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 60_000));
    if (minutes < 60) return t('minutes', { n: minutes });
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? t('hours', { n: hours }) : t('days', { n: Math.floor(hours / 24) });
  };
}

/** The screens Queue, QueueEvening and QueuePhone. */
export default function Queue() {
  const t = useTranslations('review');
  const me = useMe();
  const router = useRouter();
  const from = fromOf(useSearchParams());
  const go = (to: Partial<From>) => router.replace(withFrom('/review', { ...from, ...to }), { scroll: false });
  const query = useQuery(queue(me, from.show, from.batchId));
  const { data: own = [] } = useQuery(batches(me));
  const { data: waiting } = useQuery(queue(me, 'waiting', from.batchId));
  const count = waiting?.length ?? 0;
  return (
    <>
      <h1 className="title">{count > 0 ? t('count', { n: count }) : t('title')}</h1>
      <div className="review-list">
        <SelectField
          control={control('queue.batch')}
          label={t('batch')}
          options={[{ value: '', label: t('allBatches') }, ...own.map(({ id, name }) => ({ value: id, label: name }))]}
          value={from.batchId ?? ''}
          onChange={(batchId) => go({ batchId: batchId || undefined })}
        />
        <Tabs
          label={t('title')}
          tabs={VIEWS.map((id) => ({ id, control: control('queue.view', id), label: t(id) }))}
          value={from.show}
          onChange={(show) => go({ show: show as Show })}
        >
          <Gate query={query}>{(all) => <Lines all={all} from={from} />}</Gate>
        </Tabs>
      </div>
    </>
  );
}

function Lines({ all, from }: { all: Line[]; from: From }) {
  const t = useTranslations('review');
  const router = useRouter();
  const waited = useWaited();
  const [chosen, setChosen] = useState<string>();
  const one = all.find(({ attemptId }) => attemptId === chosen) ?? all[0];
  const pageOf = ({ attemptId }: Line) => withFrom(`/review/${attemptId}`, from);

  // J and K move the line and Enter opens it, from anywhere on the page where nothing else takes the key.
  useEffect(() => {
    const at = all.findIndex(({ attemptId }) => attemptId === one?.attemptId);
    const onKey = (event: KeyboardEvent) => {
      const { target, key } = event;
      const isInRow = target instanceof HTMLTableRowElement;
      if (event.ctrlKey || event.metaKey || event.altKey || !(target === document.body || isInRow)) return;
      if (key === 'Enter' && !isInRow && one) return router.push(withFrom(`/review/${one.attemptId}`, from));
      const step = { j: 1, k: -1 }[key.toLowerCase()];
      const next = step && all[at + step];
      if (!next) return;
      setChosen(next.attemptId);
      document.querySelector<HTMLElement>(`[data-control="queue.row.${next.attemptId}"]`)?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [all, one, from, router]);

  if (!one)
    return from.show === 'waiting' ? (
      <Empty object="stool" title={t('none')}>
        {t('noneSays')}
      </Empty>
    ) : (
      <p className="pt-4">{t('noneHere')}</p>
    );
  const columns: Column<Line>[] = [
    { id: 'trainee', title: t('trainee'), phone: 'name', cell: ({ trainee }) => trainee.name },
    { id: 'visit', title: t('visit'), phone: 'visit', cell: ({ scenario }) => scenario },
    { id: 'why', title: t('because'), phone: 'reason', cell: (line) => <Why why={whyOf(line)} /> },
  ];
  // Nobody waits for what is reviewed.
  if (from.show !== 'reviewed')
    columns.push({
      ...{ id: 'since', title: t('since'), phone: 'time', number: true },
      cell: ({ isReviewed, waitingSince }) => (isReviewed ? null : waited(waitingSince)),
    });
  return (
    <div className="grid gap-6 pt-4">
      <Table
        label={t(from.show)}
        columns={columns}
        rows={all}
        rowId={({ attemptId }) => attemptId}
        rowName={({ trainee, scenario }) => t('named', { name: trainee.name, title: scenario })}
        control={control('queue.row')}
        chosen={one.attemptId}
        onChoose={({ attemptId }) => setChosen(attemptId)}
        onOpen={(line) => router.push(pageOf(line))}
      />
      <div className="flex flex-wrap gap-3">
        <Button
          control={control('queue.openOne')}
          label={t('openOne', { name: firstName(one.trainee.name) })}
          href={pageOf(one)}
        />
        {from.show === 'waiting' && (
          <Button
            control={control('queue.several')}
            kind="paper"
            label={t('several')}
            href={withFrom('/review/group', from)}
          />
        )}
      </div>
      {from.show !== 'reviewed' && <p className="small soft">{t('order')}</p>}
    </div>
  );
}
