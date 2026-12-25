'use client';
import type { ReactNode } from 'react';
import { useMe } from '../../../api/data.ts';
import { isManager, isTrainer } from '../../../shell/roles.ts';
import { NotAllowed } from '../../../shell/trouble.tsx';

/** For those who train a batch, and for centre managers. */
export default function Layout({ children }: { children: ReactNode }) {
  const me = useMe();
  return isManager(me) || isTrainer(me) ? children : <NotAllowed belongsTo="Trainers" />;
}
