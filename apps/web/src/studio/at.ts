'use client';
import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

/** The place in the scenario that a finding of the checker leads to, such as "facts.why.tell". "" if there is none. */
export const useAt = (): string => useSearchParams().get('at') ?? '';

/** Goes to the field that has to be mended, once, when the page opens. The first of these that is there. */
export function useGoTo(...controls: (string | undefined)[]) {
  const all = controls.filter((one) => one !== undefined).join(' ');
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      for (const one of all.split(' ').filter(Boolean)) {
        const field = document.querySelector<HTMLElement>(`[data-control="${CSS.escape(one)}"]`);
        if (field) return field.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
}
