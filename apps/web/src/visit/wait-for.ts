/** Waits, but no longer than somebody wants. `orOnline`: also no longer than until the network is back. */
export function waitFor(ms: number, signal: AbortSignal, orOnline = false): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      window.removeEventListener('online', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    if (signal.aborted) return done();
    signal.addEventListener('abort', done, { once: true });
    if (orOnline) window.addEventListener('online', done, { once: true });
  });
}
