'use client';
import type { Scenario } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button, type Column, Table } from '@caresim/ui';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { useMe } from '../api/data.ts';
import { useWhen } from '../language/day.ts';
import { Gate } from '../shell/gate.tsx';
import { version, waiting } from './data.ts';
import { waitingOf } from './life.ts';

const pageOf = (one: Scenario) => `/reviews/${one.id}/${waitingOf(one)?.n}`;

/** What waits for a content reviewer, the longest first. Each leads to the screen ContentReview. */
export default function Reviews() {
  const t = useTranslations('studio');
  const router = useRouter();
  const when = useWhen();
  const query = useQuery(waiting(useMe()));
  const since = (one: Scenario) => waitingOf(one)?.updated ?? '';
  const columns: Column<Scenario>[] = [
    {
      ...{ id: 'title', title: t('scenario'), phone: 'name' },
      cell: (one) => (
        <span className="wrap-anywhere">
          {t('judging.named', { title: one.title.en, n: waitingOf(one)?.n ?? one.versions.length })}
        </span>
      ),
    },
    { id: 'by', title: t('by'), phone: 'visit', cell: (one) => <Author one={one} /> },
    { id: 'since', title: t('judging.since'), phone: 'time', cell: (one) => when(since(one)) },
    {
      ...{ id: 'acts', title: t('actions'), quiet: true, phone: 'act' },
      cell: (one) => (
        <Button
          control={control('reviews.openOne', one.id)}
          kind="text"
          label={t('judging.openOne', { title: one.title.en })}
          shown={t('judging.open')}
          href={pageOf(one)}
        />
      ),
    },
  ];
  return (
    <>
      <h1 className="title">{t('judging.waiting')}</h1>
      <Gate query={query}>
        {(all) =>
          all.length === 0 ? (
            <p>{t('judging.none')}</p>
          ) : (
            <Table
              label={t('judging.waiting')}
              columns={columns}
              rows={all.toSorted((a, b) => (since(a) < since(b) ? -1 : 1))}
              rowId={({ id }) => id}
              rowName={({ title }) => title.en}
              control={control('reviews.row')}
              onOpen={(one) => router.push(pageOf(one))}
            />
          )
        }
      </Gate>
    </>
  );
}

/** Who made this version. The list knows only who began the scenario, and that may be somebody else. */
function Author({ one }: { one: Scenario }) {
  const t = useTranslations('studio');
  const me = useMe();
  const { data } = useQuery(version(me, one.id, waitingOf(one)?.n ?? 1));
  return data?.author?.id === me.active?.id ? t('you') : data?.author?.name;
}
