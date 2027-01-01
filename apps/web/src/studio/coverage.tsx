// biome-ignore-all lint/a11y/noRedundantRoles: a table drawn as lines on a phone loses its own in some browsers.
'use client';
import type { Framework, Goal } from '@caresim/contracts';
import { control } from '@caresim/copilot/studio';
import { Button, CheckIcon, HouseIcon, SelectField, Tag, TriangleAlertIcon } from '@caresim/ui';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useState } from 'react';
import { useTranslations } from 'use-intl';
import { COURSES } from '../api/centre.ts';
import { useMe } from '../api/data.ts';
import { useDate } from '../language/day.ts';
import { Gate } from '../shell/gate.tsx';
import { isManager, isTrainer } from '../shell/roles.ts';
import { codeOf } from './aims.ts';
import { course, coverage, goals } from './data.ts';

const GoalForm = lazy(() => import('./goal-form.tsx'));

/** The screen Coverage: every criterion of a course in its official words, and the visits here that can show it. */
export default function Coverage() {
  const t = useTranslations('coverage');
  const courses = useQuery(COURSES);
  const [chosen, setChosen] = useState<string>();
  return (
    <Gate query={courses}>
      {(all) => {
        const at = all.find(({ id }) => id === chosen) ?? all[0];
        return (
          <>
            {all.length > 1 && (
              <SelectField
                control={control('coverage.course')}
                label={t('which')}
                options={all.map(({ id, code, version }) => ({ value: id, label: t('course', { code, version }) }))}
                value={at?.id ?? ''}
                onChange={setChosen}
              />
            )}
            {at && <Course key={at.id} course={at} />}
            <Own />
          </>
        );
      }}
    </Gate>
  );
}

function Course({ course: one }: { course: Omit<Framework, 'units'> }) {
  const t = useTranslations('coverage');
  const date = useDate();
  const me = useMe();
  const { id, code, version, sourceUrl, checkedOn } = one;
  const { data } = useQuery(course(id));
  const unitOf = new Map(data?.units.flatMap(({ title, criteria }) => criteria.map((it) => [it.id, codeOf(title)])));
  return (
    <>
      <p>
        {t('course', { code, version })}{' '}
        <Button control={control('coverage.source')} kind="text" label={t('source')} href={sourceUrl} />,{' '}
        {t('checked', { day: date(`${checkedOn}T06:30:00Z`) })}
      </p>
      <Gate query={useQuery(coverage(me, id))}>
        {(items) => (
          <div>
            <table className="table table-read" role="table" aria-label={t('table')}>
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader" scope="col">
                    {t('criterion')}
                  </th>
                  <th role="columnheader" scope="col">
                    {t('visits')}
                  </th>
                  <th role="columnheader" scope="col">
                    <span className="vh">{t('count')}</span>
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {items.map(({ criterionId, text, scenarios: visits }) => (
                  <tr key={criterionId} role="row">
                    <th role="rowheader" scope="row">
                      {text}
                      {/* Each unit counts from PC1 again. */}
                      <span className="small soft block">{unitOf.get(criterionId)}</span>
                    </th>
                    <td role="cell">
                      {visits.map(({ id: visit, name }) => (
                        <p key={visit}>{name}</p>
                      ))}
                    </td>
                    <td role="cell">
                      <Tag
                        icon={visits.length > 0 ? CheckIcon : TriangleAlertIcon}
                        tone={visits.length > 0 ? 'plain' : 'safety'}
                      >
                        {visits.length > 0 ? `${visits.length}` : t('none')}
                      </Tag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Gate>
    </>
  );
}

const button = (id: string | undefined) => () =>
  document.querySelector<HTMLElement>(`[data-control="${id ? `coverage.change.${id}` : 'coverage.add'}"]`);

/** What the centre added itself. It stands apart from the course, so that nobody takes one for the other. */
function Own() {
  const t = useTranslations('coverage');
  const me = useMe();
  const query = useQuery(goals(me));
  const [open, setOpen] = useState<{ goal: Goal | undefined }>();
  const [said, setSaid] = useState<string>();
  // A reviewer reads them.
  const mayChange = isTrainer(me) || isManager(me);
  return (
    <section className="grid gap-3">
      <h2 className="heading">{t('own')}</h2>
      <Gate query={query}>
        {(all) => {
          const active = all.filter((one) => one.active);
          if (active.length === 0) return <p>{t('noneOwn')}</p>;
          return (
            <ul className="list">
              {active.map((goal) => {
                const name = goal.text.en ?? Object.values(goal.text)[0] ?? '';
                return (
                  <li key={goal.id}>
                    <HouseIcon />
                    <span className="flex-1 wrap-anywhere">{name}</span>
                    {mayChange && (
                      <Button
                        control={control('coverage.change', goal.id)}
                        kind="text"
                        label={t('changeOne', { name })}
                        shown={t('change')}
                        onClick={() => setOpen({ goal })}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          );
        }}
      </Gate>
      <p role="status" className="empty:hidden">
        {said}
      </p>
      {mayChange && (
        <p>
          <Button
            control={control('coverage.add')}
            kind="paper"
            label={t('add')}
            onClick={() => setOpen({ goal: undefined })}
          />
        </p>
      )}
      <Suspense>
        {open && (
          <GoalForm
            goal={open.goal}
            returnTo={button(open.goal?.id)}
            onClose={() => setOpen(undefined)}
            onDone={(words) => {
              setOpen(undefined);
              setSaid(words);
            }}
          />
        )}
      </Suspense>
    </section>
  );
}
