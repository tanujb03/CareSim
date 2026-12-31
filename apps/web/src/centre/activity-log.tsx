'use client';
import { type AuditEntry, dayInIndia } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { Button, type Column, DatePicker, SelectField, Table } from '@caresim/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocale, useTranslations } from 'use-intl';
import { activity } from '../api/centre.ts';
import { useMe } from '../api/data.ts';
import { useDate, useWhen } from '../language/day.ts';
import { Gate } from '../shell/gate.tsx';
import { type Change, useChanges } from './changes.tsx';
import { since } from './since.ts';

/** Before there was a CareSim, so every day can be chosen. */
const EARLIEST = '2026-01-01';

/** The list of the screen Activity, by person and by day. */
export default function ActivityLog() {
  const t = useTranslations('activity');
  const today = useTranslations('people')('today');
  const locale = useLocale();
  const me = useMe();
  const [now] = useState(() => dayInIndia(new Date()));
  const when = useWhen();
  const date = useDate();
  const shown = (day: string) => (day === now ? today : date(`${day}T06:30:00Z`));
  const { did, changes, people } = useChanges();
  const [actorId, setActorId] = useState('');
  const [from, setFrom] = useState(() => since(new Date()));
  const [to, setTo] = useState(now);
  const [most, setMost] = useState(1);
  const [open, setOpen] = useState<string>();
  const query = useQuery(activity(me, { actorId: actorId || undefined, from, to }, most));
  /** A new question begins with its first page. */
  const ask = (change: () => void) => {
    change();
    setMost(1);
    setOpen(undefined);
  };
  const staff = people.filter(({ id, roles }) => id === actorId || roles.some((role) => role !== 'trainee'));
  const days = { earliest: EARLIEST, locale };
  const columns: Column<AuditEntry>[] = [
    {
      ...{ id: 'who', title: t('who'), phone: 'name' },
      cell: ({ actor, byCopilot }) => (
        <>
          {actor.name || t('someone')} {byCopilot && <span className="small soft">{t('byCopilot')}</span>}
        </>
      ),
    },
    { id: 'what', title: t('what'), phone: 'visit', cell: did },
    { id: 'when', title: t('when'), phone: 'reason', cell: ({ at }) => when(at) },
  ];
  return (
    <>
      <div className="filters">
        <SelectField
          control={control('activity.who')}
          label={t('who')}
          options={[{ value: '', label: t('everyone') }, ...staff.map(({ id, name }) => ({ value: id, label: name }))]}
          value={actorId}
          onChange={(next) => ask(() => setActorId(next))}
        />
        <DatePicker
          {...days}
          control={control('activity.from')}
          label={t('from')}
          shown={shown(from)}
          value={from}
          onChange={(day) => ask(() => setFrom(day))}
        />
        <DatePicker
          {...days}
          control={control('activity.to')}
          label={t('to')}
          shown={shown(to)}
          value={to}
          onChange={(day) => ask(() => setTo(day))}
        />
      </div>
      <Gate query={query}>
        {({ items, more }) =>
          items.length === 0 ? (
            <p>{t('none')}</p>
          ) : (
            <>
              <Table
                label={t('table')}
                columns={columns}
                rows={items}
                rowId={({ id }) => id}
                rowName={(entry) => `${entry.actor.name || t('someone')}: ${did(entry)}`}
                control={control('activity.row')}
                onOpen={({ id }) => setOpen(open === id ? undefined : id)}
                below={(entry) => entry.id === open && <Details changes={changes(entry)} />}
              />
              {more && (
                <Button
                  control={control('activity.showMore')}
                  kind="text"
                  label={t('showMore')}
                  onClick={() => setMost(most + 1)}
                />
              )}
            </>
          )
        }
      </Gate>
    </>
  );
}

function Details({ changes }: { changes: Change[] }) {
  const t = useTranslations('activity');
  if (changes.length === 0) return <p className="soft">{t('noDetails')}</p>;
  return (
    <dl className="details">
      {changes.map(({ name, label, before, after }) => (
        <div key={name} className="details-line">
          <dt className="details-name">{label}</dt>
          {before !== undefined && (
            <dd>
              <span className="small soft">{t('before')}</span> {before}
            </dd>
          )}
          <dd>
            <span className="small soft">{t('after')}</span> {after}
          </dd>
        </div>
      ))}
    </dl>
  );
}
