'use client';
import type { CheckReport, ScenarioContent } from '@caresim/contracts';
import { useEffect, useState } from 'react';

/** How long nobody has to type before the scenario is walked. */
const QUIET = 400;

export type Checking = { readonly report?: CheckReport; readonly isFailed?: true };

/**
 * Walks the scenario in the background after every change. What is found belongs to the words it was found in, so
 * after the next change there is no report until the new one is ready.
 */
export function useCheck(content: ScenarioContent, approved: string, isOn: boolean): Checking {
  const [last, setLast] = useState<Checking & { of?: ScenarioContent }>({});
  useEffect(() => {
    if (!isOn) return;
    const stop = new AbortController();
    const { signal } = stop;
    const walk = async () => {
      try {
        const { checkInBackground } = await import('../checker/check.ts');
        const report = await checkInBackground(content, { approved: approved.split(' ').filter(Boolean), signal });
        setLast({ of: content, report });
      } catch {
        if (!signal.aborted) setLast({ of: content, isFailed: true });
      }
    };
    const timer = setTimeout(() => void walk(), QUIET);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [content, approved, isOn]);
  return last.of === content ? last : {};
}
