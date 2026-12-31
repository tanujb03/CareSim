'use client';
import type { ReactNode } from 'react';
import { useMe } from '../../../api/data.ts';
import { isTrainer } from '../../../shell/roles.ts';
import { NotAllowed } from '../../../shell/trouble.tsx';

/** Trainers review visits. */
export default function Layout({ children }: { children: ReactNode }) {
  return isTrainer(useMe()) ? <div className="wide">{children}</div> : <NotAllowed belongsTo="Trainers" />;
}
