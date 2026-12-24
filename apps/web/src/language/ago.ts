'use client';
import { useFormatter } from 'use-intl';

/** "2 hours ago", counted from when the data came. Never in the future: the phone's clock can be behind the server's. */
export function useAgo(): (at: string, cameAt: number) => string {
  const format = useFormatter();
  return (at, cameAt) => {
    const then = new Date(at);
    return format.relativeTime(then, new Date(Math.max(cameAt, then.getTime())));
  };
}
