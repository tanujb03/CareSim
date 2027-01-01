'use client';
import { control } from '@caresim/copilot';
import { BellIcon, Button } from '@caresim/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'use-intl';
import { useMe } from '../../../api/data.ts';
import { assignments } from '../../../assignments/data.ts';
import { Visits } from '../../../before/visits.tsx';
import { Gate } from '../../../shell/gate.tsx';
import { isTrainee } from '../../../shell/roles.ts';
import { NotAllowed } from '../../../shell/trouble.tsx';

/** The visits that were set for this person (screens "Home", "HomeEvening" and "HomeEmpty"). */
export default function Page() {
  const t = useTranslations();
  const me = useMe();
  const query = useQuery({ ...assignments(me, 'open'), enabled: isTrainee(me) });
  if (!isTrainee(me)) return <NotAllowed belongsTo="Trainees" />;
  return (
    <div className="grid content-start gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="body soft">
          {me.name}
          {me.memberships.length > 1 && `, ${me.active?.centre}`}
        </p>
        <Button
          control={control('visits.messages')}
          kind="paper"
          icon={BellIcon}
          iconOnly
          count={me.unread}
          label={me.unread > 0 ? t('messages.waiting', { count: me.unread }) : t('messages.title')}
          href="/messages"
        />
      </div>
      <Gate query={query}>{(visits) => <Visits visits={visits} />}</Gate>
    </div>
  );
}
