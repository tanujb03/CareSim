'use client';
import type { Me } from '@caresim/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Fragment, type ReactNode, useEffect } from 'react';
import { codeOf, ME } from '../api/data.ts';
import { isHere } from '../api/heard.ts';
import { GuestBar } from '../guest/guest-bar.tsx';
import { forgetGuest, wasGuest } from '../landing/guest.ts';
import { useLook } from '../providers.tsx';
import { Gate } from './gate.tsx';

/** The wall alone, while it is not known who is here. */
const Bare = ({ children }: { children?: ReactNode }) => <main className="wall min-h-dvh">{children}</main>;

/** Waits until it is known who is here, and shows the app as they want it. Nobody: to the door. */
export function SignedIn({ children }: { children: (me: Me) => ReactNode }) {
  const query = useQuery(ME);
  const data = useQueryClient();
  const router = useRouter();
  const look = useLook();
  const me = query.data;
  const signedOut = codeOf(query.error) === 'UNAUTHENTICATED';
  useEffect(() => {
    if (!signedOut) return;
    // Nothing of the last person stays in memory.
    data.clear();
    isHere(undefined);
    look(undefined);
    // A guest has nothing to sign in with. Their two hours are over, or they have left.
    router.replace(wasGuest() ? '/' : '/sign-in');
  }, [signedOut, data, router, look]);
  const who = me && !signedOut ? `${me.id} ${me.active?.id}` : undefined;
  useEffect(() => {
    if (who !== undefined) isHere(who);
  }, [who]);
  const isPerson = me?.kind === 'person';
  useEffect(() => {
    if (isPerson) forgetGuest();
  }, [isPerson]);
  useEffect(() => {
    // Not once they are signed out, or a shared phone would keep the light of the last person.
    if (me && !signedOut) look({ ...me.settings, keep: !me.sharedPhone });
  }, [me, signedOut, look]);
  if (signedOut) return <Bare />;
  // Another person, signed in from another tab, begins with a fresh page.
  if (me)
    return (
      <Fragment key={me.id}>
        {me.kind === 'guest' && <GuestBar me={me} />}
        {children(me)}
      </Fragment>
    );
  return (
    <Bare>
      <Gate query={query}>{() => null}</Gate>
    </Bare>
  );
}
