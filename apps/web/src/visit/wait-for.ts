type Until = {
  /** Nobody wants it any more. */
  readonly signal: AbortSignal;
  /** Somebody does not want to wait any longer. */
  readonly hurry?: AbortSignal;
  /** Also no longer than until the network is back. */
  readonly orOnline?: boolean;
};

/** Waits, but no longer than somebody wants. */
export function waitFor(ms: number, { signal, hurry, orOnline = false }: Until): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      hurry?.removeEventListener('abort', done);
      window.removeEventListener('online', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    if (signal.aborted || hurry?.aborted) return done();
    signal.addEventListener('abort', done, { once: true });
    hurry?.addEventListener('abort', done, { once: true });
    if (orOnline) window.addEventListener('online', done, { once: true });
  });
}
