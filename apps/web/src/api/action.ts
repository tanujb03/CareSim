'use client';
import { useCallback, useRef, useState } from 'react';

/** One thing a person does with a button: a second press during the first does nothing, and what went wrong is kept to be said. */
export function useAction<A extends unknown[]>(work: (...given: A) => Promise<void>) {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const run = useCallback(
    async (...given: A) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      setError(undefined);
      try {
        await work(...given);
      } catch (problem) {
        setError(problem);
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [work],
  );
  const clear = useCallback(() => setError(undefined), []);
  return { run, busy, error, clear };
}
