'use client';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { useMe } from '../../../../api/data.ts';
import { Briefing } from '../../../../before/briefing.tsx';
import { library } from '../../../../before/data.ts';
import { Gate } from '../../../../shell/gate.tsx';
import { isTrainee } from '../../../../shell/roles.ts';
import { NotAllowed, NotFound } from '../../../../shell/trouble.tsx';

/** The same before a visit on one's own (screen "Briefing"). */
export default function Page() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations();
  const me = useMe();
  const query = useQuery({ ...library(me), enabled: isTrainee(me) });
  if (!isTrainee(me)) return <NotAllowed belongsTo="Trainees" />;
  return (
    <Gate query={query}>
      {(items) => {
        const item = items.find(({ scenarioId }) => scenarioId === id);
        if (!item) return <NotFound />;
        const { people, briefing, contentNote, practise, languages, whyClosed } = item;
        return (
          <Briefing
            back="/practise"
            {...{ people, briefing, contentNote, practise, languages }}
            own={me.settings.language}
            hints={t('briefing.hintsOn')}
            readers={t('briefing.onlyYou')}
            recorded={[t('recorded.ownWords')]}
            // A guest's visits are those of the demo, and counted as such (SDD 12.6).
            what={{ kind: me.kind === 'guest' ? 'demo' : 'free', scenarioId: id }}
            closed={whyClosed}
          />
        );
      }}
    </Gate>
  );
}
