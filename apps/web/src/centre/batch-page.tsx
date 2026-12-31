'use client';
import type { AnswerOf, Me, Person } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Bars, Button, type Column, SelectField, Table } from '@caresim/ui';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { call } from '../api/call.ts';
import { batch, batches, inBatch } from '../api/centre.ts';
import { of, useMay, useMe } from '../api/data.ts';
import { useLastSeen, useWhen } from '../language/day.ts';
import { queue, REVIEW, withFrom } from '../review/data.ts';
import { Gate } from '../shell/gate.tsx';
import { isManager, isTrainer } from '../shell/roles.ts';
import { useNewCode } from './new-code.tsx';

const ArchiveDialog = lazy(() => import('./archive-dialog.tsx'));

type Numbers = AnswerOf<'insight.batch'>;
type Missed = Numbers['missed'][number];
/** Its name begins like the names of the reviews: whatever is reviewed changes the numbers. */
const insight = (me: Me, id: string) =>
  queryOptions({
    queryKey: [...REVIEW, ...of(me), 'insight', id],
    queryFn: ({ signal }) => call('insight.batch', { params: { id } }, { signal }),
  });
/** With fewer people a bar would be about single ones (API 3). */
const SMALLEST_GROUP = 5;

/** What stands open on the right: how a number came about. */
type Open = { readonly person: string } | { readonly goal: string };

/** The screen BatchPage. The new sign-in code is the screen NewCode. */
export default function BatchPage({ id }: { id: string }) {
  const t = useTranslations('batches');
  const me = useMe();
  const may = useMay();
  const router = useRouter();
  const query = useQuery(batch(me, id));
  const { data: all = [] } = useQuery(batches(me));
  const [isArchiving, setArchiving] = useState(false);
  return (
    <Gate query={query}>
      {(one) => {
        const { name, trainers } = one;
        // Whoever only manages the centre sees the numbers, and opens no visit.
        const isTheirs = isTrainer(me) && trainers.some((trainer) => trainer.id === me.active?.id);
        return (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="title wrap-anywhere">{name}</h1>
              {isManager(me) && (
                <span className="flex gap-3">
                  <Button
                    control={control('batch.change')}
                    kind="paper"
                    label={t('changeOne', { name })}
                    shown={t('change')}
                    href={`/centre/batches?batch=${id}`}
                  />
                  {may('batches.archive') && (
                    <Button
                      control={control('batches.openArchive')}
                      kind="text"
                      label={t('archiveOne', { name })}
                      shown={t('archive')}
                      onClick={() => setArchiving(true)}
                    />
                  )}
                </span>
              )}
            </div>
            {all.length > 1 && (
              <SelectField
                control={control('batch.choose')}
                label={t('batch')}
                options={[
                  ...(all.some((other) => other.id === id) ? [] : [{ value: id, label: name }]),
                  ...all.map((other) => ({ value: other.id, label: other.name })),
                ]}
                value={id}
                onChange={(next) => router.push(`/batches/${next}`)}
              />
            )}
            <Shown key={id} id={id} name={name} isTheirs={isTheirs} />
            {isArchiving && (
              <Suspense>
                <ArchiveDialog
                  batch={one}
                  onClose={() => setArchiving(false)}
                  onDone={() => router.push('/centre/batches')}
                />
              </Suspense>
            )}
          </>
        );
      }}
    </Gate>
  );
}

function Shown({ id, name, isTheirs }: { id: string; name: string; isTheirs: boolean }) {
  const me = useMe();
  const query = useQuery(insight(me, id));
  const [open, setOpen] = useState<Open>();
  const from = useRef<Element>(null);
  const show = (next: Open) => {
    from.current = document.activeElement;
    setOpen(next);
  };
  const close = () => {
    setOpen(undefined);
    if (from.current instanceof HTMLElement) from.current.focus();
  };
  const numbers = query.data;
  const goal = open && 'goal' in open ? numbers?.missed.find((one) => one.criterionId === open.goal) : undefined;
  const person =
    open && 'person' in open ? numbers?.trainees.find(({ trainee }) => trainee.id === open.person) : undefined;
  return (
    <div className={goal || person ? 'cols-side' : undefined}>
      <div className="batch-main">
        <Gate query={query}>
          {(all) => (
            <>
              <Stats id={id} all={all} isTheirs={isTheirs} />
              <OftenMissed all={all} onOpen={(criterionId) => show({ goal: criterionId })} />
            </>
          )}
        </Gate>
        <People id={id} name={name} numbers={numbers} onOpen={(one) => show({ person: one })} />
      </div>
      {goal && <OneGoal key={goal.criterionId} goal={goal} onClose={close} />}
      {person && <OnePerson key={person.trainee.id} batchId={id} one={person} isTheirs={isTheirs} onClose={close} />}
    </div>
  );
}

/** Three numbers. Those about visits lead to the list that they count. */
function Stats({ id, all: { people, visits }, isTheirs }: { id: string; all: Numbers; isTheirs: boolean }) {
  const t = useTranslations('batches');
  const stat = (which: 'waiting' | 'reviewed') => {
    const n = visits[which];
    const words = t(which === 'waiting' && isTheirs ? 'waitingForYou' : which, { n });
    return isTheirs ? (
      <Button
        control={control('batch.visits', which)}
        kind="text"
        label={`${n} ${words}`}
        shown={words}
        href={withFrom('/review', { show: which, batchId: id })}
      />
    ) : (
      words
    );
  };
  return (
    <dl className="stats">
      <div className="stat">
        <dt>{t('peopleCount', { n: people })}</dt>
        <dd>{people}</dd>
      </div>
      <div className="stat">
        <dt>{stat('reviewed')}</dt>
        <dd>{visits.reviewed}</dd>
      </div>
      <div className="stat">
        <dt>{stat('waiting')}</dt>
        <dd>{visits.waiting}</dd>
      </div>
    </dl>
  );
}

function OftenMissed({ all, onOpen }: { all: Numbers; onOpen: (criterionId: string) => void }) {
  const t = useTranslations('batches');
  const { people, missed, visits } = all;
  const isSmall = people < SMALLEST_GROUP;
  const opens = ({ criterionId, text }: Missed) => ({
    control: control('batch.goal', criterionId),
    label: t('openGoal', { goal: text }),
    onClick: () => onOpen(criterionId),
  });
  return (
    <section>
      <h2 className="heading">{t('missed')}</h2>
      {missed.length === 0 && <p>{t(visits.waiting + visits.reviewed === 0 ? 'noVisits' : 'noneMissed')}</p>}
      {missed.length > 0 && !isSmall && (
        <Bars
          bars={missed.map((goal) => ({
            ...{ name: goal.text, reviewed: goal.reviewed, aiOnly: goal.aiOnly, total: people },
            open: opens(goal),
          }))}
        />
      )}
      {missed.length > 0 && isSmall && (
        <>
          <ul className="list">
            {missed.map((goal) => (
              <li key={goal.criterionId}>
                <Button {...opens(goal)} kind="text" shown={goal.text} />
                <span className="soft">{t('apart', { reviewed: goal.reviewed, aiOnly: goal.aiOnly })}</span>
              </li>
            ))}
          </ul>
          <p className="small soft">{t('smallGroup', { least: SMALLEST_GROUP })}</p>
        </>
      )}
    </section>
  );
}

type Row = { person: Person; finished: number | undefined; lastFinished: string | undefined };
type PeopleProps = { id: string; name: string; numbers: Numbers | undefined; onOpen: (id: string) => void };

function People({ id, name, numbers, onOpen }: PeopleProps) {
  const t = useTranslations('batches');
  const people = useTranslations('people');
  const lastSeen = useLastSeen();
  const query = useQuery(inBatch(useMe(), id));
  const may = useMay();
  const newCode = useNewCode((person: Person) =>
    document.querySelector<HTMLElement>(`[data-control="batch.newCode.${person.id}"]`),
  );
  const columns: Column<Row>[] = [
    { id: 'name', title: t('name'), phone: 'name', cell: ({ person }) => person.name },
    {
      ...{ id: 'finished', title: t('finished'), phone: 'visit', number: true },
      cell: ({ finished }) =>
        finished !== undefined && (
          <>
            <span className="batch-wide">{finished}</span>
            <span className="batch-phone">{t('finishedShort', { n: finished })}</span>
          </>
        ),
    },
    {
      ...{ id: 'last', title: t('lastFinished'), phone: 'reason' },
      cell: ({ lastFinished }) => numbers && lastSeen(lastFinished),
    },
    {
      ...{ id: 'code', title: people('newCode'), quiet: true, phone: 'time' },
      cell: ({ person }) => (
        <Button
          control={control('batch.newCode', person.id)}
          kind="text"
          label={`${people('newCode')}: ${person.name}`}
          shown={people('newCode')}
          onClick={() => newCode.make(person)}
        />
      ),
    },
  ];
  // Nobody of the demo signs in, so there is no code to give.
  const shown = columns.filter(({ id: column }) => column !== 'code' || may('people.resetSecret'));
  return (
    <section>
      <div role="alert" className="empty:hidden">
        {newCode.wrong && <p>{newCode.wrong}</p>}
      </div>
      <Gate query={query}>
        {(all) => {
          const rows = all
            .filter(({ roles }) => roles.includes('trainee'))
            .map((person): Row => {
              const one = numbers?.trainees.find(({ trainee }) => trainee.id === person.id);
              return { person, finished: one?.finished, lastFinished: one?.lastFinished };
            });
          return rows.length === 0 ? (
            <p>{t('nobody')}</p>
          ) : (
            <Table
              label={t('peopleIn', { name })}
              columns={shown}
              rows={rows}
              rowId={({ person }) => person.id}
              rowName={({ person }) => person.name}
              control={control('batch.person')}
              onOpen={({ person }) => onOpen(person.id)}
            />
          );
        }}
      </Gate>
      {newCode.box}
    </section>
  );
}

/** The right side. The focus goes there, and back when it is closed. */
function Side({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  const t = useTranslations('batches');
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus(), []);
  return (
    <aside className="review-side">
      <h2 ref={head} tabIndex={-1} className="heading wrap-anywhere">
        {title}
      </h2>
      {children}
      <p>
        <Button control={control('batch.close')} kind="paper" label={t('close')} onClick={onClose} />
      </p>
    </aside>
  );
}

/** Whose visits made the two numbers of a goal. They stay two lists. */
function OneGoal({ goal, onClose }: { goal: Missed; onClose: () => void }) {
  const t = useTranslations('batches');
  const { text, visits, reviewed, aiOnly } = goal;
  const part = (title: string, isReviewed: boolean, n: number) =>
    n > 0 && (
      <section>
        <h3 className="font-semibold">{title}</h3>
        {visits && (
          <ul className="list">
            {visits
              .filter((one) => one.reviewed === isReviewed)
              .map(({ attemptId, trainee }) => (
                <li key={attemptId}>
                  <Button
                    control={control('batch.visit', attemptId)}
                    kind="text"
                    label={t('visitOf', { name: trainee.name })}
                    shown={trainee.name}
                    href={`/review/${attemptId}`}
                  />
                </li>
              ))}
          </ul>
        )}
      </section>
    );
  return (
    <Side title={<span data-private="">{text}</span>} onClose={onClose}>
      <p>{t('goalSays')}</p>
      {part(t('missedReviewed', { n: reviewed }), true, reviewed)}
      {part(t('missedAi', { n: aiOnly }), false, aiOnly)}
      {!visits && <p className="small soft">{t('onlyTrainers')}</p>}
    </Side>
  );
}

type OnePersonProps = {
  batchId: string;
  one: Numbers['trainees'][number];
  isTheirs: boolean;
  onClose: () => void;
};
/** The finished visits of one person that were set for this batch. */
function OnePerson({ batchId, one: { trainee, finished }, isTheirs, onClose }: OnePersonProps) {
  const t = useTranslations('batches');
  const me = useMe();
  const when = useWhen();
  const query = useQuery({ ...queue(me, 'all', batchId), enabled: isTheirs });
  return (
    <Side title={trainee.name} onClose={onClose}>
      <p>{t('finishedVisits', { n: finished })}</p>
      {!isTheirs && finished > 0 && <p className="small soft">{t('onlyTrainers')}</p>}
      {isTheirs && finished > 0 && (
        <Gate query={query}>
          {(all) => (
            <ul className="list">
              {all
                .filter((line) => line.trainee.id === trainee.id)
                .map(({ attemptId, scenario, isReviewed, waitingSince }) => (
                  <li key={attemptId}>
                    <span>
                      <Button
                        control={control('batch.visit', attemptId)}
                        kind="text"
                        label={scenario}
                        href={`/review/${attemptId}`}
                      />
                      <span className="small soft block">
                        {t(isReviewed ? 'isReviewed' : 'isWaiting', { when: when(waitingSince) })}
                      </span>
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </Gate>
      )}
    </Side>
  );
}
