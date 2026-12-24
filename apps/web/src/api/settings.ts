'use client';
import type { Settings } from '@caresim/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useAction } from './action.ts';
import { ME, useMe, useSend } from './data.ts';

/** Changes one's own settings. The page follows at once, and goes back if the API says no. */
export function useSettings() {
  const { settings } = useMe();
  const data = useQueryClient();
  const send = useSend();
  const { run, busy, error } = useAction(async (changes: Partial<Settings>) => {
    const put = (next: Settings) => data.setQueryData(ME.queryKey, (me) => me && { ...me, settings: next });
    put({ ...settings, ...changes });
    try {
      data.setQueryData(ME.queryKey, await send('me.update', { body: changes }));
    } catch (problem) {
      put(settings);
      throw problem;
    }
  });
  return { settings, change: (changes: Partial<Settings>) => void run(changes), busy, error };
}
