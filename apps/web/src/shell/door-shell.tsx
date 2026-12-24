'use client';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ALIVE } from '../api/data.ts';
import { Gate } from './gate.tsx';

/** The frame of every page before signing in. It asks for the server at once, which wakes it (SDD 19). */
export function DoorShell({ children }: { children: ReactNode }) {
  const query = useQuery(ALIVE);
  return (
    <main className="wall min-h-dvh">
      <Gate query={query}>{() => <div className="px-4 pt-6 pb-6">{children}</div>}</Gate>
    </main>
  );
}
