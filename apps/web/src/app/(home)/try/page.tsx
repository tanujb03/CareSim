'use client';
import { lazy, Suspense } from 'react';
import { useMe } from '../../../api/data.ts';
import { isReviewer, isTrainer } from '../../../shell/roles.ts';
import { NotAllowed } from '../../../shell/trouble.tsx';

const TryVisit = lazy(() => import('../../../studio/try-visit.tsx'));

/** The screen TrainerPractice, for those who set visits and those who judge them. */
export default function Page() {
  const me = useMe();
  if (!isTrainer(me) && !isReviewer(me)) return <NotAllowed belongsTo="Trainers" />;
  return (
    <div className="wide">
      <Suspense>
        <TryVisit />
      </Suspense>
    </div>
  );
}
