'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

/**
 * Asks once before somebody leaves a page that shows what cannot be shown again (screen InviteCodes). Links of the app
 * wait for the answer. For closing or loading the page again, the browser asks in its own words. The Back button is not
 * stopped: what is shown stays in memory for five minutes, so Forward brings it back.
 */
export function useAskOnce(matters: boolean) {
  const router = useRouter();
  const [asked, setAsked] = useState(false);
  const [to, setTo] = useState<string>();
  const ask = matters && !asked;
  useEffect(() => {
    if (!ask) return;
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      const elsewhere = event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0;
      if (!link || elsewhere || link.origin !== location.origin) return;
      event.preventDefault();
      event.stopPropagation();
      setTo(link.pathname + link.search);
    };
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    // Before React and the router hear of it.
    window.addEventListener('click', onClick, { capture: true });
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('click', onClick, { capture: true });
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [ask]);
  const answer = (leave: boolean) => {
    setAsked(true);
    setTo(undefined);
    if (leave && to !== undefined) router.push(to);
  };
  return { asking: to !== undefined, answer };
}
