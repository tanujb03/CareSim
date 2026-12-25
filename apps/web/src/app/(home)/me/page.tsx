'use client';
import { lazy, Suspense } from 'react';
import { useMe } from '../../../api/data.ts';

// By itself, or the first load of this page would be too big (design section 20).
const MyChoices = lazy(() => import('../../../me/my-choices.tsx'));

/** The screen Me. "My records and choices" comes with S6-03. */
export default function Page() {
  const { name, active } = useMe();
  return (
    <div className="grid content-start gap-4">
      <h1 className="title">{name}</h1>
      <p className="body soft">{active?.centre}</p>
      <Suspense>
        <MyChoices />
      </Suspense>
    </div>
  );
}
