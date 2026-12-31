'use client';
import type { Assignment } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, Door } from '@caresim/ui';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { useDue } from '../language/day.ts';
import { sorted } from './data.ts';
import { SmallDoor } from './small-door.tsx';

/** More doors than this would be a corridor. The others stand below them in rows. */
const DOORS = 3;

const beforeIt = (id: string) => `/visits/${id}`;
/** One that is begun goes on where it was left. */
const wayInto = ({ id, openAttemptId }: Assignment) =>
  openAttemptId === undefined
    ? { name: 'visits.goIn' as const, href: beforeIt(id) }
    : { name: 'visits.continue' as const, href: `/visit/${openAttemptId}` };

function useNote(): (visit: Assignment) => string {
  const t = useTranslations('visits');
  const due = useDue();
  return ({ mode, attemptsLeft, due: day }) =>
    [t(mode), ...(attemptsLeft === undefined ? [] : [t('triesLeft', { count: attemptsLeft })]), due(day)].join(' ');
}

/** Who is expecting somebody today (screens "Home", "HomeEvening" and "HomeEmpty"). */
export function Visits({ visits }: { visits: readonly Assignment[] }) {
  const t = useTranslations('visits');
  const errors = useTranslations('errors');
  const note = useNote();
  const { waiting, shut, again } = sorted(visits);
  return (
    <>
      <h1 className="sign">{waiting.length > 0 ? t('expecting', { count: waiting.length }) : t('none')}</h1>
      {waiting.slice(0, DOORS).map((visit) => (
        <OpenDoor key={visit.id} visit={visit} note={note(visit)} />
      ))}
      {waiting.length > DOORS && (
        <ul className="list">
          {waiting.slice(DOORS).map((visit) => (
            <SmallDoor key={visit.id} id={visit.id} title={visit.title} {...wayInto(visit)}>
              {note(visit)}
            </SmallDoor>
          ))}
        </ul>
      )}
      {shut.map(({ id, title, paused }) => (
        <Door
          key={id}
          control={control('visits.goIn', id)}
          title={title}
          note={errors(paused ? 'SCENARIO_SUSPENDED' : 'ATTEMPT_LIMIT')}
        />
      ))}
      {waiting.length === 0 && (
        <div className="empty">
          <span className="clay empty-stool" />
          <h2 className="heading">{t('whenever')}</h2>
          <p className="body">{t('onYourOwn')}</p>
          <Button control={control('visits.practise')} label={t('practise')} href="/practise" />
        </div>
      )}
      {again.length > 0 && (
        <section className="grid gap-2">
          <h2 className="heading">{t('again')}</h2>
          <ul className="list">
            {again.map(({ id, title }) => (
              <SmallDoor key={id} name="visits.again" id={id} title={title} href={beforeIt(id)} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function OpenDoor({ visit, note }: { visit: Assignment; note: string }) {
  const t = useTranslations('visits');
  const router = useRouter();
  const { id, title, openAttemptId, people } = visit;
  const { name: way, href } = wayInto(visit);
  const name = people?.[0]?.name;
  const isBegun = openAttemptId !== undefined;
  return (
    <Door
      control={control(way, id)}
      title={isBegun && name !== undefined ? t('leftOff', { name }) : title}
      note={isBegun && name !== undefined ? `${title}. ${note}` : note}
      goIn={t(isBegun ? 'continue' : 'goIn')}
      href={href}
      onIn={() => router.push(href)}
    />
  );
}
