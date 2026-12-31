'use client';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ASSIGNMENTS } from '../assignments/data.ts';
import { After } from './after.tsx';
import { Practice } from './practice.tsx';
import { Stopped } from './stopped.tsx';
import { useVisit } from './use-visit.ts';
import { isOver } from './visit.ts';
import { VisitFrame } from './visit-frame.tsx';

/**
 * Everything of a visit in one piece, with its addresses: while it goes on, once it is over, and once it has
 * stopped. Going from one to the other loads nothing, so it works without a network too.
 */
export default function OpenVisit({ id }: { id: string }) {
  const { standing, visit } = useVisit(id);
  const path = usePathname();
  const data = useQueryClient();
  // What the lists said before the visit is not true after it.
  useEffect(() => data.removeQueries({ queryKey: ASSIGNMENTS }), [data]);
  const address = `/visit/${id}`;
  const attempt = standing.at === 'here' ? standing.attempt : undefined;
  const over = attempt !== undefined && isOver(attempt);

  // Whoever was there when it ended sees the light first. The page of the visit says when that has passed.
  const [wasOpen, setWasOpen] = useState(false);
  if (attempt && !over && !wasOpen) setWasOpen(true);
  const [isDone, setDone] = useState(false);
  const onOver = useCallback(() => setDone(true), []);

  // He may have ended the visit in the very moment they asked for help. The number to call stays all the same.
  const [isAsked, setAsked] = useState(false);
  const needsHelp = path === `${address}/stop` && (isAsked || !over || attempt.status === 'stopped');
  const isStopped = needsHelp || attempt?.status === 'stopped';
  const isAfter = over && !isStopped && (!wasOpen || isDone);
  // The path not taken lies under the page after the visit. That page knows whether there is one.
  const afterwards = path === `${address}/after/path` ? path : `${address}/after`;
  const is = isStopped ? `${address}/stop` : isAfter ? afterwards : address;
  const isKnown = attempt !== undefined || isStopped;
  useEffect(() => {
    if (isKnown && path !== is) window.history.replaceState(null, '', is);
  }, [isKnown, path, is]);

  const isHere = attempt !== undefined;
  useEffect(() => {
    if (needsHelp && isHere) void visit.stopForHelp();
  }, [needsHelp, isHere, visit]);

  if (isStopped) return <Stopped attempt={attempt} isAsked={isAsked && needsHelp} />;
  return (
    <VisitFrame standing={standing} visit={visit}>
      {(now) =>
        isAfter ? (
          <After attempt={now.attempt} />
        ) : (
          <Practice
            now={now}
            visit={visit}
            onOver={onOver}
            onHelp={() => {
              setAsked(true);
              window.history.pushState(null, '', `${address}/stop`);
            }}
          />
        )
      }
    </VisitFrame>
  );
}
