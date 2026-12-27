'use client';
import type { ReactNode } from 'react';
import { CannotLoad } from '../shell/trouble.tsx';
import { Waking } from '../shell/waking.tsx';
import { Elsewhere, InOtherTab } from './elsewhere.tsx';
import { useVisit } from './use-visit.ts';
import type { Attempt, Visit } from './visit.ts';

/**
 * A visit with everything that can stand in the way of it. The page itself is shown only while the visit is on this
 * device, in this tab. As soon as it is not, that page is gone with all it holds, also what was typed and not yet sent.
 */
export function VisitFrame({ id, children }: { id: string; children: (attempt: Attempt, visit: Visit) => ReactNode }) {
  const { standing, visit } = useVisit(id);
  switch (standing.at) {
    case 'opening':
      return <Waking />;
    case 'failed':
      return <CannotLoad error={standing.error} onTryAgain={visit.tryAgain} />;
    case 'otherTab':
      return <InOtherTab />;
    case 'elsewhere':
      return <Elsewhere standing={standing} visit={visit} />;
    case 'here':
      // No AI service may read along (INV-01, SDD 18), so the Copilot is shown nothing of it.
      return <div data-private="">{children(standing.attempt, visit)}</div>;
  }
}
