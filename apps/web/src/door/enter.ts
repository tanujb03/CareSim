'use client';
import type { Me } from '@caresim/contracts';
import { useReducedMotion } from '@caresim/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { ALIVE, ME } from '../api/data.ts';

/** The screen SignIn: "the door opens (0.7 s)". */
const DOOR_OPENS = 700;

/** What happens once somebody is let in. Whatever the last person left in memory goes first. */
export function useEnter() {
  const data = useQueryClient();
  const router = useRouter();
  const still = useReducedMotion();
  const [opening, setOpening] = useState(false);
  const enter = useCallback(
    (me: Me, to: string, withDoor: boolean) => {
      data.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== ALIVE.queryKey[0] });
      data.setQueryData(ME.queryKey, me);
      if (!withDoor || still) return router.replace(to);
      setOpening(true);
      router.prefetch(to);
      setTimeout(() => router.replace(to), DOOR_OPENS);
    },
    [data, router, still],
  );
  return { enter, opening };
}
