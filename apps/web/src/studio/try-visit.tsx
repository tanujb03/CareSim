'use client';
import type { Scenario, Version } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button, type Column, SelectField, Table } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'use-intl';
import { useMe } from '../api/data.ts';
import { inOrder, offeredTo, useLanguageName } from '../centre/languages.ts';
import { wrongFields } from '../door/form.ts';
import { useProblem } from '../language/problems.ts';
import { Gate } from '../shell/gate.tsx';
import { useStart } from '../visit/start.ts';
import { scenarios, version } from './data.ts';
import { missingIn } from './findings.ts';
import { nextOf, openOf } from './life.ts';

type Status = Version['status'];
/** Retired versions are not tried any more: nobody will be sent on them. */
type Row = { readonly scenario: Scenario; readonly n: number; readonly status: Exclude<Status, 'retired'> };
const rowsOf = (all: readonly Scenario[]): Row[] =>
  all.flatMap((scenario) =>
    [openOf(scenario), nextOf(scenario)].flatMap((one) =>
      one && one.status !== 'retired' ? [{ scenario, n: one.n, status: one.status }] : [],
    ),
  );
type Language = Version['languages'][number]['language'];

/** The screen TrainerPractice: a real visit with one version, that only the person themselves sees. */
export default function TryVisit() {
  const t = useTranslations('tryVisit');
  const me = useMe();
  const data = useQueryClient();
  const nameOf = useLanguageName();
  const format = useFormatter();
  const problem = useProblem();
  const [language, setLanguage] = useState<string>(me.settings.language);
  const [refused, setRefused] = useState<string>();
  const { run, busy, error, clear } = useStart('/try');
  const looking = useRef(false);
  const query = useQuery(scenarios(me, 'all', '', []));

  const goIn = async ({ scenario, n }: Row) => {
    if (busy || looking.current) return;
    looking.current = true;
    clear();
    setRefused(undefined);
    const title = scenario.title.en;
    try {
      // As it is now, because a draft may have been saved a moment ago.
      const { id, content } = await data.fetchQuery({ ...version(me, scenario.id, n), staleTime: 0 });
      const ready = inOrder(Object.keys(content.text)).filter((one) => missingIn(content, one).length === 0);
      if (ready.length === 0) return setRefused(t('noLanguage', { title }));
      if (!ready.includes(language))
        return setRefused(t('notIn', { title, language: nameOf(language), ready: format.list(ready.map(nameOf)) }));
      tried.current = title;
      await run({ kind: 'preview', versionId: id, language: language as Language });
    } catch (failed) {
      setRefused(problem(failed));
    } finally {
      looking.current = false;
    }
  };
  const tried = useRef('');
  const isIncomplete = wrongFields(error).has('versionId');
  const wrong =
    refused ??
    (error === undefined ? undefined : isIncomplete ? t('incomplete', { title: tried.current }) : problem(error));
  const columns: Column<Row>[] = [
    { id: 'visit', title: t('visit'), phone: 'name', cell: ({ scenario }) => scenario.title.en },
    { id: 'version', title: t('version'), phone: 'visit', cell: ({ n, status }) => t(`status.${status}`, { n }) },
    {
      ...{ id: 'goIn', title: t('goIn'), quiet: true, phone: 'time' },
      cell: (row) => (
        <Button
          control={control('try.goIn', idOf(row))}
          kind="text"
          label={t('goInto', { title: row.scenario.title.en, n: row.n })}
          shown={t('goIn')}
          onClick={() => void goIn(row)}
        />
      ),
    },
  ];
  return (
    <>
      <h1 className="title">{t('title')}</h1>
      <p className="review-why">{t('says')}</p>
      <Gate query={query}>
        {(all) => {
          const rows = rowsOf(all);
          if (rows.length === 0) return <p>{t('none')}</p>;
          return (
            <>
              <SelectField
                control={control('try.language')}
                label={t('language')}
                options={offeredTo([language]).map((value) => ({ value, label: nameOf(value) }))}
                value={language}
                onChange={(next) => {
                  clear();
                  setRefused(undefined);
                  setLanguage(next);
                }}
              />
              <div role="alert" className="empty:hidden">
                {wrong && <p>{wrong}</p>}
              </div>
              <Table
                label={t('title')}
                columns={columns}
                rows={rows}
                rowId={idOf}
                rowName={({ scenario, n }) => t('goInto', { title: scenario.title.en, n })}
                control={control('try.row')}
                onOpen={(row) => void goIn(row)}
              />
              {rows.some(({ status }) => status === 'draft') && <p className="small soft">{t('savingEnds')}</p>}
            </>
          );
        }}
      </Gate>
    </>
  );
}
const idOf = ({ scenario, n }: Row): string => `${scenario.id}-${n}`;
