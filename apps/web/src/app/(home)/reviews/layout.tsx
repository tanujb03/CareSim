'use client';
import type { ReactNode } from 'react';
import { useMe } from '../../../api/data.ts';
import { isReviewer } from '../../../shell/roles.ts';
import { NotAllowed } from '../../../shell/trouble.tsx';

/** Only content reviewers decide. */
export default function Layout({ children }: { children: ReactNode }) {
  return isReviewer(useMe()) ? <div className="wide">{children}</div> : <NotAllowed belongsTo="Reviewers" />;
}
