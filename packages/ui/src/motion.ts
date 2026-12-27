'use client';
import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function listen(changed: () => void) {
  const query = window.matchMedia(QUERY);
  query.addEventListener('change', changed);
  const chosen = new MutationObserver(changed);
  chosen.observe(document.documentElement, { attributeFilter: ['data-motion'] });
  return () => {
    query.removeEventListener('change', changed);
    chosen.disconnect();
  };
}

/** True when the person asked for less motion: their device, or us, which stands on the root as data-motion. */
export const wantsLessMotion = (): boolean =>
  window.matchMedia(QUERY).matches || document.documentElement.dataset.motion === 'reduced';

/** The same for a component. The server cannot know, so it says no. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(listen, wantsLessMotion, () => false);
}
