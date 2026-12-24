'use client';
import type { Me } from '@caresim/contracts';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { homeOf } from '../shell/roles.ts';
import { SignedIn } from '../shell/signed-in.tsx';

/** S3-11 builds the landing page. Until then: the door, or one's own first page. */
export default function Page() {
  return <SignedIn>{(me) => <Onward me={me} />}</SignedIn>;
}

function Onward({ me }: { me: Me }) {
  const router = useRouter();
  const to = homeOf(me);
  useEffect(() => router.replace(to), [router, to]);
  return <main className="wall min-h-dvh" />;
}
