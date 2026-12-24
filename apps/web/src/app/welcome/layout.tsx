'use client';
import type { ReactNode } from 'react';
import { SignedIn } from '../../shell/signed-in.tsx';

/** The first time: one thing on each page, and no way around it in a bar. */
export default function Layout({ children }: { children: ReactNode }) {
  return <SignedIn>{() => <main className="wall flex min-h-dvh flex-col">{children}</main>}</SignedIn>;
}
