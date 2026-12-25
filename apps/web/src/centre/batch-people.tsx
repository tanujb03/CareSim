'use client';
import type { Person } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, SelectField } from '@caresim/ui';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { batch, batches, inBatch } from '../api/centre.ts';
import { useMe } from '../api/data.ts';
import { useLastSeen } from '../language/day.ts';
import { Gate } from '../shell/gate.tsx';
import { useNewCode } from './new-code.tsx';
import { loginOf } from './person.ts';

/**
 * Who is in a batch, and a new sign-in code for each (screen NewCode). S3-10 builds the rest of the screen BatchPage
 * around it.
 */
export default function BatchPeople({ id }: { id: string }) {
  const t = useTranslations('batches');
  const me = useMe();
  const router = useRouter();
  const query = useQuery(batch(me, id));
  const { data: all = [] } = useQuery(batches(me));
  return (
    <Gate query={query}>
      {({ name }) => (
        <>
          <h1 className="title">{name}</h1>
          {all.length > 1 && (
            <SelectField
              control={control('batch.choose')}
              label={t('batch')}
              options={[
                ...(all.some((one) => one.id === id) ? [] : [{ value: id, label: name }]),
                ...all.map((one) => ({ value: one.id, label: one.name })),
              ]}
              value={id}
              onChange={(next) => router.push(`/batches/${next}`)}
            />
          )}
          <People id={id} name={name} />
        </>
      )}
    </Gate>
  );
}

function People({ id, name }: { id: string; name: string }) {
  const t = useTranslations('batches');
  const people = useTranslations('people');
  const lastSeen = useLastSeen();
  const query = useQuery(inBatch(useMe(), id));
  const newCode = useNewCode((person: Person) =>
    document.querySelector<HTMLElement>(`[data-control="batch.newCode.${person.id}"]`),
  );
  return (
    <>
      <div role="alert" className="empty:hidden">
        {newCode.wrong && <p>{newCode.wrong}</p>}
      </div>
      <Gate query={query}>
        {(all) => {
          const trainees = all.filter(({ roles }) => roles.includes('trainee'));
          return trainees.length === 0 ? (
            <p>{t('nobody')}</p>
          ) : (
            <ul className="list" aria-label={t('peopleIn', { name })}>
              {trainees.map((person) => (
                <li key={person.id} className="flex-wrap">
                  <span className="min-w-0 flex-1">
                    <b>{person.name}</b>
                    <span className="small soft block">
                      {loginOf(person)}. {t('lastHere', { when: lastSeen(person.lastSeen) })}
                    </span>
                  </span>
                  <Button
                    control={control('batch.newCode', person.id)}
                    kind="text"
                    label={`${people('newCode')}: ${person.name}`}
                    shown={people('newCode')}
                    onClick={() => newCode.make(person)}
                  />
                </li>
              ))}
            </ul>
          );
        }}
      </Gate>
      {newCode.box}
    </>
  );
}
