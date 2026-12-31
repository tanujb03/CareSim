'use client';
import { useMe } from '../../../api/data.ts';
import { Practise } from '../../../before/practise.tsx';
import { isTrainee } from '../../../shell/roles.ts';
import { NotAllowed } from '../../../shell/trouble.tsx';

export default function Page() {
  const me = useMe();
  if (!isTrainee(me)) return <NotAllowed belongsTo="Trainees" />;
  return (
    <div className="grid content-start gap-4">
      <Practise me={me} />
    </div>
  );
}
