'use client';
import type { ReactNode } from 'react';
import { useMe } from '../../../api/data.ts';
import { SaidHere } from '../../../review/said.tsx';
import { isTrainer } from '../../../shell/roles.ts';
import { NotAllowed } from '../../../shell/trouble.tsx';

/** Trainers review visits. */
export default function Layout({ children }: { children: ReactNode }) {
  if (!isTrainer(useMe())) return <NotAllowed belongsTo="Trainers" />;
  return (
    <div className="wide">
      <SaidHere>{children}</SaidHere>
    </div>
  );
}
