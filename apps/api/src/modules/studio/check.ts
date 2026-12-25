import { Worker } from 'node:worker_threads';
import type { ScenarioContent } from '@caresim/contracts';
import type { CheckResult } from '@caresim/engine';

export type ToChecker = { readonly content: ScenarioContent; readonly approved: readonly string[] };
export type FromChecker = { readonly situations: number } | { readonly result: CheckResult };

type Options = {
  /** The languages a reviewer has approved. */
  approved?: readonly string[];
  /** Stops the check at once. The promise is then refused with the signal's reason. */
  signal?: AbortSignal;
  /** Called now and then with the number of situations found so far. */
  onProgress?: (situations: number) => void;
};

// Beside this file: as TypeScript in development and in tests, as JavaScript once it is built.
const WORKER = new URL(import.meta.url.endsWith('.ts') ? './check-worker.ts' : './check-worker.js', import.meta.url);

/**
 * Checks a scenario in a thread of its own, so that a large one never holds up other people's requests. The content
 * must have passed the contract's schema already. Ending the thread is how a check is stopped.
 */
export function checkInThread(
  content: ScenarioContent,
  options: Options = {},
): Promise<CheckResult & { readonly ms: number }> {
  const { approved = [], signal, onProgress } = options;
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const start = performance.now();
    const thread = new Worker(WORKER, { workerData: { content, approved } satisfies ToChecker });
    const stop = () => end(() => reject(signal?.reason));
    // What the thread said before it was ended may still be on its way here.
    let isOver = false;
    const end = (answer: () => void) => {
      if (isOver) return;
      isOver = true;
      signal?.removeEventListener('abort', stop);
      answer();
      void thread.terminate();
    };
    signal?.addEventListener('abort', stop);
    thread.on('message', (message: FromChecker) => {
      if (isOver) return;
      if ('result' in message) {
        end(() => resolve({ ...message.result, ms: Math.round(performance.now() - start) }));
        return;
      }
      try {
        onProgress?.(message.situations);
      } catch (error) {
        // Thrown from here it would belong to no request, and end the whole server.
        end(() => reject(error));
      }
    });
    thread.on('error', (error) => end(() => reject(error)));
    thread.on('exit', () => end(() => reject(new Error('The checker ended without an answer'))));
  });
}
