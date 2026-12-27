'use client';
import { type ReactNode, useEffect, useRef } from 'react';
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
  // Whatever comes after the first page has changed by itself, and has to be said to somebody who cannot see it.
  const isLater = useRef(false);
  useEffect(() => {
    if (standing.at !== 'opening') isLater.current = true;
  }, [standing.at]);
  switch (standing.at) {
    case 'opening':
      return <Waking />;
    case 'failed':
      return <CannotLoad error={standing.error} onTryAgain={visit.tryAgain} />;
    case 'otherTab':
      return <InOtherTab isNews={isLater.current} />;
    case 'elsewhere':
      // Each move is a new page: nothing that was asked or typed before it counts any more.
      return <Elsewhere key={standing.movedAt ?? ''} standing={standing} visit={visit} isNews={isLater.current} />;
    case 'here':
      return <Here isNews={isLater.current}>{children(standing.attempt, visit)}</Here>;
  }
}

/** No AI service may read along (INV-01, SDD 18), so the Copilot is shown nothing of it. */
function Here({ isNews, children }: { isNews: boolean; children: ReactNode }) {
  const page = useRef<HTMLDivElement>(null);
  const wasNews = useRef(isNews);
  useEffect(() => {
    if (wasNews.current) page.current?.focus();
  }, []);
  return (
    <div ref={page} tabIndex={-1} data-private="">
      {children}
    </div>
  );
}
