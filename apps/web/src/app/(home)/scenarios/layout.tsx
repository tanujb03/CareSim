'use client';
import type { ReactNode } from 'react';
import { useMe } from '../../../api/data.ts';
import { NotAllowed } from '../../../shell/trouble.tsx';
import { mayRead } from '../../../studio/life.ts';

/** Trainers write scenarios, reviewers and managers read them. */
export default function Layout({ children }: { children: ReactNode }) {
  return mayRead(useMe()) ? <div className="wide">{children}</div> : <NotAllowed belongsTo="Studio" />;
}
