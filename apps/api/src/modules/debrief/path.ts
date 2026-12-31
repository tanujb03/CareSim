import { Worker } from 'node:worker_threads';
import type { ScenarioContent } from '@caresim/contracts';
import type { PathNotTaken } from '@caresim/engine';
import type { TurnDoc } from '../../data/collections.ts';

export type ToPathFinder = {
  readonly content: ScenarioContent;
  readonly turns: readonly Pick<TurnDoc, 'n' | 'events' | 'state'>[];
};

// Beside this file: as TypeScript in development and in tests, as JavaScript once it is built.
const WORKER = new URL(import.meta.url.endsWith('.ts') ? './path-worker.ts' : './path-worker.js', import.meta.url);

/** The path not taken (SDD 12.4), in a thread of its own: a large scenario must not hold up other people's requests. */
export function pathInThread(content: ScenarioContent, turns: ToPathFinder['turns']): Promise<PathNotTaken> {
  const needed = turns.map(({ n, events, state }) => ({ n, events, state }));
  return new Promise((resolve, reject) => {
    const thread = new Worker(WORKER, { workerData: { content, turns: needed } satisfies ToPathFinder });
    thread.once('message', resolve);
    thread.once('error', reject);
    // After an answer this changes nothing any more.
    thread.once('exit', () => reject(new Error('The path finder ended without an answer')));
  });
}
