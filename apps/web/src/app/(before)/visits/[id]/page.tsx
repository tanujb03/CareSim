'use client';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useFormatter, useTranslations } from 'use-intl';
import { useMe } from '../../../../api/data.ts';
import { assignment } from '../../../../assignments/data.ts';
import { Briefing } from '../../../../before/briefing.tsx';
import { Gate } from '../../../../shell/gate.tsx';
import { isTrainee } from '../../../../shell/roles.ts';
import { NotAllowed } from '../../../../shell/trouble.tsx';

/** Before a visit that a trainer has set (screen "Briefing"). */
export default function Page() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations('briefing');
  const errors = useTranslations('errors');
  const guest = useTranslations('guest');
  const format = useFormatter();
  const me = useMe();
  const query = useQuery({ ...assignment(me, id), enabled: isTrainee(me) });
  if (!isTrainee(me)) return <NotAllowed belongsTo="Trainees" />;
  return (
    <Gate query={query}>
      {(visit) => {
        const { briefing = '', contentNote, people = [], practise = [], recorded = [], trainers = [] } = visit;
        const { languages, limit, attemptsLeft, hints, supervised, status, openAttemptId, paused } = visit;
        const isBegun = openAttemptId !== undefined;
        const why =
          me.kind === 'guest'
            ? guest('fromPractise')
            : status === 'closed'
              ? t('closed')
              : paused && !isBegun
                ? errors('SCENARIO_SUSPENDED')
                : attemptsLeft === 0 && !isBegun
                  ? errors('ATTEMPT_LIMIT')
                  : undefined;
        return (
          <Briefing
            back="/visits"
            {...{ people, briefing, contentNote, practise, recorded, languages }}
            own={me.settings.language}
            hints={
              limit === undefined || attemptsLeft === undefined
                ? t(hints ? 'hintsOn' : 'hintsOff')
                : t('tries', { limit, left: attemptsLeft })
            }
            readers={trainers.length > 0 ? t('canRead', { names: format.list(trainers) }) : undefined}
            what={{ kind: 'assigned', assignmentId: id }}
            needsCode={supervised}
            closed={why}
          />
        );
      }}
    </Gate>
  );
}
