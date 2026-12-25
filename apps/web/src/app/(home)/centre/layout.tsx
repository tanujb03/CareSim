'use client';
import type { ReactNode } from 'react';
import { useMe } from '../../../api/data.ts';
import { isManager } from '../../../shell/roles.ts';
import { NotAllowed } from '../../../shell/trouble.tsx';

/** The pages of the centre manager. The API refuses everybody else too. */
export default function Layout({ children }: { children: ReactNode }) {
  return isManager(useMe()) ? children : <NotAllowed belongsTo="Managers" />;
}
