'use client';
import type { ReactNode } from 'react';
import { SignedIn } from '../../shell/signed-in.tsx';

/** A visit has the whole screen, without the bar. */
export default function Layout({ children }: { children: ReactNode }) {
  return <SignedIn>{() => <main className="wall flex min-h-dvh flex-col">{children}</main>}</SignedIn>;
}
