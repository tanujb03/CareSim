'use client';
import type { Settings } from '@caresim/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { ME, useMe, useSend } from './data.ts';

/**
 * Changes one's own settings. The page follows at once, and goes back if the API says no. Several changes are sent one
 * after another, so that the last press wins.
 */
export function useSettings() {
  const { id, settings } = useMe();
  const data = useQueryClient();
  const send = useSend();
  const line = useRef(Promise.resolve());
  const waiting = useRef(0);
  const [error, setError] = useState<unknown>();
  const change = useCallback(
    (changes: Partial<Settings>) => {
      const before = data.getQueryData(ME.queryKey)?.settings;
      const put = (some: Partial<Settings> | undefined) =>
        data.setQueryData(ME.queryKey, (me) => (me?.id === id ? { ...me, settings: { ...me.settings, ...some } } : me));
      // A question asked before this change must not answer after it.
      void data.cancelQueries({ queryKey: ME.queryKey });
      put(changes);
      setError(undefined);
      waiting.current += 1;
      line.current = line.current.then(async () => {
        try {
          // Somebody else signed in from another tab while this one waited. It is not theirs.
          if (data.getQueryData(ME.queryKey)?.id !== id) return;
          const { settings: saved } = await send('me.update', { body: changes });
          if (waiting.current === 1) put(saved);
        } catch (problem) {
          const back = Object.keys(changes).map((name) => [name, before && Reflect.get(before, name)]);
          put(Object.fromEntries(back));
          setError(problem);
        } finally {
          waiting.current -= 1;
        }
      });
    },
    [data, send, id],
  );
  return { settings, change, error };
}
