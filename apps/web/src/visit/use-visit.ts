'use client';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useFollow, useSend } from '../api/data.ts';
import { deviceKeys } from './device-keys.ts';
import { takeTab } from './one-tab.ts';
import { createVisit, type Standing, type Visit } from './visit.ts';

const OPENING: Standing = { at: 'opening' };

/** One visit, for as long as the page is open. Leaving the page forgets the conversation and lets another tab act. */
export function useVisit(id: string): { standing: Standing; visit: Visit } {
  const send = useSend();
  const follow = useFollow();
  const visit = useMemo(() => createVisit({ id, send, follow, keys: deviceKeys, takeTab }), [id, send, follow]);
  useEffect(() => visit.open(), [visit]);
  const standing = useSyncExternalStore(visit.listen, visit.now, () => OPENING);
  return { standing, visit };
}
