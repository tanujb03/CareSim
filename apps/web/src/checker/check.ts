import type { CheckReport, ScenarioContent } from '@caresim/contracts';
import { proxy, wrap } from 'comlink';
import type { checkerWork } from './work.ts';

type Options = {
  /** The languages a reviewer has approved. */
  approved?: readonly string[];
  /** Stops the check at once. The promise is then refused with the signal's reason. */
  signal?: AbortSignal;
  /** Called now and then with the number of situations found so far. */
  onProgress?: (situations: number) => void;
};

/**
 * Checks a scenario in a background worker. Each check has a worker of its own, and ending that worker is how a check
 * is stopped: while it walks, a worker does not listen.
 */
export async function checkInBackground(content: ScenarioContent, options: Options = {}): Promise<CheckReport> {
  const { approved = [], signal, onProgress = () => {} } = options;
  signal?.throwIfAborted();
  const worker = new Worker(new URL('./checker.worker.ts', import.meta.url), { type: 'module' });
  // What the worker said before it was ended may still be on its way here.
  let isOver = false;
  const tell = (situations: number) => {
    if (!isOver) onProgress(situations);
  };
  let stop = () => {};
  const stopped = new Promise<never>((_, refuse) => {
    stop = () => {
      isOver = true;
      refuse(signal?.reason);
    };
    signal?.addEventListener('abort', stop);
    worker.addEventListener('error', ({ message }) => refuse(new Error(`The checker cannot run: ${message}`)));
  });
  try {
    return await Promise.race([wrap<typeof checkerWork>(worker).check(content, approved, proxy(tell)), stopped]);
  } finally {
    isOver = true;
    signal?.removeEventListener('abort', stop);
    worker.terminate();
  }
}
