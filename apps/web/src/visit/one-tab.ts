/**
 * One tab for each visit (SDD 9.3). A copied tab has a copy of the key, and the server cannot tell the two apart, so the
 * browser's own lock does. It calls `onHeld` as soon as this tab has it, at once or when the other tab closes. What comes
 * back gives it up, or stops waiting for it.
 *
 * Every browser we support has the lock on a secure page. Where it is missing, the server decides alone.
 */
export function takeTab(visit: string, onHeld: () => void): () => void {
  const stop = new AbortController();
  let giveUp = () => {};
  const until = new Promise<void>((resolve) => {
    giveUp = resolve;
  });
  const held = () => {
    if (stop.signal.aborted) return undefined;
    onHeld();
    return until;
  };
  const locks: LockManager | undefined = navigator.locks;
  if (locks) locks.request(`caresim.visit.${visit}`, { signal: stop.signal }, held).catch(() => {});
  else queueMicrotask(held);
  return () => {
    stop.abort();
    giveUp();
  };
}
