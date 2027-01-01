'use client';
import { type AnswerOf, LIMITS } from '@caresim/contracts';
import { control } from '@caresim/copilot/review';
import { Button, type Column, Table } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useCritical } from '../api/critical.ts';
import { useMe } from '../api/data.ts';
import { StandingWords } from '../centre/standing.tsx';
import { useWhen } from '../language/day.ts';
import { Gate } from '../shell/gate.tsx';
import { type From, fromOf, type Line, queue, REVIEW, withFrom } from './data.ts';
import { Why, whyOf } from './queue.tsx';

/** Why a visit needs a look of its own. The API decides again, and never lets one of them through (INV-13). */
export function whyAlone(line: Line): Parameters<typeof Why>[0]['why'] | undefined {
  const why = whyOf(line);
  if (why !== 'oldest') return why;
  if (line.scoresDiffer) return 'scoresDiffer';
  return line.opened === undefined ? 'notOpened' : undefined;
}

/** The screen GroupReview, for the batch that was chosen in the list. */
export default function Group() {
  const { batchId } = fromOf(useSearchParams());
  const from: From = { show: 'waiting', batchId };
  return <Gate query={useQuery(queue(useMe(), 'waiting', batchId))}>{(all) => <Shown all={all} from={from} />}</Gate>;
}

type Done = { answer: AnswerOf<'review.completeGroup'> | undefined; lines: readonly Line[] };
function Shown({ all, from }: { all: Line[]; from: From }) {
  const t = useTranslations('review');
  const me = useMe();
  const router = useRouter();
  const data = useQueryClient();
  const when = useWhen();
  const [done, setDone] = useState<Done>();
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (done) result.current?.focus();
  }, [done]);
  const ready = all.filter((line) => whyAlone(line) === undefined);
  const alone = all.filter((line) => whyAlone(line) !== undefined);
  const now = ready.slice(0, LIMITS.groupReview);
  const sent = useRef<readonly Line[]>([]);
  const { press, standing, busy } = useCritical('review.completeGroup', {
    done: (answer) => {
      setDone({ answer, lines: sent.current });
      void data.invalidateQueries({ queryKey: REVIEW });
    },
    // Whatever of them was marked does not wait any more. The API decides each one by itself, so each is looked for, and
    // in the list: to read a visit counts as opening it, and what nobody has seen could then be marked (INV-13).
    look: async () => {
      const waiting = await data.fetchQuery({ ...queue(me, 'waiting', from.batchId), staleTime: 0 });
      const gone = sent.current.filter((line) => !waiting.some(({ attemptId }) => attemptId === line.attemptId));
      if (gone.length > 0) sent.current = gone;
      return gone.length > 0;
    },
  });
  const open = ({ attemptId }: Line) => router.push(withFrom(`/review/${attemptId}`, from));
  const names: Column<Line>[] = [
    { id: 'trainee', title: t('trainee'), phone: 'name', cell: ({ trainee }) => trainee.name },
    { id: 'visit', title: t('visit'), phone: 'visit', cell: ({ scenario }) => scenario },
  ];
  const table = {
    rowId: ({ attemptId }: Line) => attemptId,
    rowName: ({ trainee, scenario }: Line) => t('named', { name: trainee.name, title: scenario }),
    onOpen: open,
  };
  return (
    <>
      <p className="crumb">
        <Button control={control('review.back')} kind="text" label={t('title')} href={withFrom('/review', from)} />
      </p>
      <h1 className="title">{t('group', { n: ready.length })}</h1>
      {done && (
        <div ref={result} tabIndex={-1} role="status">
          <Outcome done={done} />
        </div>
      )}
      {ready.length > 0 && (
        <>
          <p>{t('groupSays', { n: ready.length })}</p>
          <Table
            {...table}
            label={t('ready')}
            control={control('group.ready')}
            rows={ready}
            columns={[
              ...names,
              {
                ...{ id: 'opened', title: t('opened'), phone: 'time' },
                cell: ({ opened }) => opened !== undefined && when(opened),
              },
            ]}
          />
          {ready.length > now.length && <p>{t('groupMost', { most: LIMITS.groupReview })}</p>}
          <p>
            <Button
              control={control('group.mark')}
              label={t('markSeveral', { n: now.length })}
              onClick={(event) => {
                if (busy) return;
                sent.current = now;
                setDone(undefined);
                void press(event.nativeEvent, { body: { attemptIds: now.map(({ attemptId }) => attemptId) } });
              }}
            />
          </p>
          <StandingWords standing={standing} />
        </>
      )}
      {alone.length > 0 && (
        <>
          <h2 className="heading">{t('alone', { n: alone.length })}</h2>
          <Table
            {...table}
            label={t('alone', { n: alone.length })}
            control={control('group.alone')}
            chosen={ready.length > 0 ? null : undefined}
            rows={alone}
            columns={[
              ...names,
              {
                ...{ id: 'why', title: t('aloneWhy'), phone: 'reason' },
                cell: (line) => <Why why={whyAlone(line) ?? 'oldest'} />,
              },
            ]}
          />
        </>
      )}
    </>
  );
}

/** What was marked, and what was not and why. Without an answer only that it was done is known. */
function Outcome({ done: { answer, lines } }: { done: Done }) {
  const t = useTranslations('review');
  return (
    <>
      <p>{t('marked', { n: answer?.marked.length ?? lines.length })}</p>
      {answer?.skipped.map(({ attemptId, why }) => {
        const line = lines.find((one) => one.attemptId === attemptId);
        return line && <p key={attemptId}>{t('skipped', { name: line.trainee.name, title: line.scenario, why })}</p>;
      })}
    </>
  );
}
