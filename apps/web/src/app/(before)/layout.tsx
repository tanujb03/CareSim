'use client';
import type { ReactNode } from 'react';
import { SignedIn } from '../../shell/signed-in.tsx';

/** Before a visit there is one thing to do, and its button stands where the places are on other pages. */
export default function Layout({ children }: { children: ReactNode }) {
  return <SignedIn>{() => <main className="wall flex min-h-dvh flex-col">{children}</main>}</SignedIn>;
}
