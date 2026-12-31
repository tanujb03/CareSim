'use client';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';
import { codeOf, ME } from '../api/data.ts';
import { Gate } from '../shell/gate.tsx';
import { homeOf } from '../shell/roles.ts';
import { wasGuest } from './guest.ts';
import { Landing } from './landing.tsx';

/** Somebody may be signed in here: they go on to their page. A guest, or nobody after all, sees the landing page. */
export function Known() {
  const query = useQuery(ME);
  const router = useRouter();
  const guest = useSyncExternalStore(
    () => () => {},
    wasGuest,
    () => false,
  );
  const me = query.data;
  const to = me && me.kind !== 'guest' ? homeOf(me) : undefined;
  useEffect(() => {
    if (to) router.replace(to);
  }, [router, to]);
  // A guest who comes back does not wait for a server that is asleep.
  if (me?.kind === 'guest' || (!me && guest) || codeOf(query.error) === 'UNAUTHENTICATED') return <Landing />;
  return (
    <main className="wall min-h-dvh">
      <Gate query={query}>{() => null}</Gate>
    </main>
  );
}
