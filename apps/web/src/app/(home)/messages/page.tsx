'use client';
import type { Notification } from '@caresim/contracts';
import { control, useControl } from '@caresim/copilot';
import { BellIcon, Button, DoorOpenIcon, Link, UserRoundCheckIcon } from '@caresim/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ComponentType } from 'react';
import { useTranslations } from 'use-intl';
import { useAction } from '../../../api/action.ts';
import { latest, ME, useMe, useSend } from '../../../api/data.ts';
import { useAgo } from '../../../language/ago.ts';
import { useProblem } from '../../../language/problems.ts';
import { Gate } from '../../../shell/gate.tsx';
import { PageHead } from '../../../shell/page-head.tsx';
import { homeOf } from '../../../shell/roles.ts';

/** One for each kind of message. A kind that is newer than this page gets the bell. */
const ICONS: Readonly<Partial<Record<string, ComponentType>>> = {
  visit_reviewed: UserRoundCheckIcon,
  visit_ready: DoorOpenIcon,
};

/** The screen Notifications. */
export default function Page() {
  const t = useTranslations('messages');
  const me = useMe();
  const problem = useProblem();
  const data = useQueryClient();
  const send = useSend();
  const mine = latest(me);
  const query = useQuery(mine);
  const { run, error } = useAction(async (which: { all: true } | { ids: string[] }) => {
    const { unread } = await send('notifications.read', { body: which });
    data.setQueryData(ME.queryKey, (known) => known && { ...known, unread });
    await data.invalidateQueries({ queryKey: mine.queryKey });
  });
  const waiting = query.data?.items.some(({ read }) => !read) ?? false;
  return (
    <div className="grid content-start gap-4">
      <PageHead back="messages.back" backLabel={t('back')} href={homeOf(me)} title={t('title')}>
        {waiting && (
          <Button
            control={control('messages.readAll')}
            kind="text"
            label={t('readAll')}
            onClick={() => void run({ all: true })}
          />
        )}
      </PageHead>
      <div role="alert" className="empty:hidden">
        {error !== undefined && <p className="body">{problem(error)}</p>}
      </div>
      <Gate query={query}>
        {({ items }) =>
          items.length === 0 ? (
            <p className="body">{t('none')}</p>
          ) : (
            <ul className="list">
              {items.map((one) => (
                <Row
                  key={one.id}
                  message={one}
                  cameAt={query.dataUpdatedAt}
                  onOpen={() => void (one.read || run({ ids: [one.id] }))}
                />
              ))}
            </ul>
          )
        }
      </Gate>
    </div>
  );
}

type RowProps = { message: Notification; cameAt: number; onOpen: () => void };
function Row({ message, cameAt, onOpen }: RowProps) {
  const t = useTranslations('messages');
  const ago = useAgo();
  const { id, kind, text, about, link, at, read } = message;
  const when = ago(at, cameAt);
  const marks = useControl('messages.open', { label: text, kind: 'list item' }, id);
  const Icon = ICONS[kind] ?? BellIcon;
  return (
    <li>
      <Icon />
      <Link {...marks} href={link} className="message" onClick={onOpen}>
        <span className={read ? 'body' : 'label'}>{text}</span>
        <span className="small soft block">{about ? t('when', { about, when }) : when}</span>
      </Link>
    </li>
  );
}
