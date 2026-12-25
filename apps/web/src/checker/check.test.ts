import type { ScenarioContent } from '@caresim/contracts';
import { checkScenario } from '@caresim/engine';
import { expose } from 'comlink';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { checkInBackground } from './check.ts';
import { checkerWork } from './work.ts';

// A worker that is only a channel to the same code, because there are no web workers here. The real one is tested in a
// browser: "pnpm --filter @caresim/tests run checker".
const workers: FakeWorker[] = [];
let answers = true;
class FakeWorker extends EventTarget {
  readonly #channel = new MessageChannel();
  isRunning = true;
  constructor() {
    super();
    workers.push(this);
    this.#channel.port1.onmessage = ({ data }) => this.dispatchEvent(new MessageEvent('message', { data }));
    if (answers) expose(checkerWork, this.#channel.port2);
  }
  postMessage(message: unknown, transfer: Transferable[] = []) {
    this.#channel.port1.postMessage(message, transfer);
  }
  terminate() {
    this.isRunning = false;
    this.#channel.port1.close();
    this.#channel.port2.close();
  }
}

beforeEach(() => {
  workers.length = 0;
  answers = true;
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => vi.unstubAllGlobals());

const content: ScenarioContent = {
  meta: { topics: [], safetyCritical: false },
  criteria: [],
  characters: [],
  facts: [],
  vars: [{ id: 'trust', start: 3 }],
  stages: [{ id: 'door' }],
  events: [{ id: 'greeted', group: 'good', own: false }],
  rules: [{ id: 'greet', on: 'greeted', do: [{ add: 'trust', by: 1 }], when: [{ var: 'trust', atMost: 9 }] }],
  endings: [],
  rubric: [],
  perception: [],
  hints: [],
  text: {},
};

test('the answer is that of the engine, with the time it took, and the worker is gone', async () => {
  const heard: number[] = [];
  const result = await checkInBackground(content, { approved: ['en'], onProgress: (n) => heard.push(n) });
  const { ms, ...rest } = result;
  expect(rest).toEqual(checkScenario(content, ['en']));
  expect(ms).toBeGreaterThanOrEqual(0);
  expect(heard.length).toBeGreaterThan(0);
  expect(heard.at(-1)).toBeLessThanOrEqual(result.size);
  expect(workers.map((worker) => worker.isRunning)).toEqual([false]);
});

test('a check can be stopped, and its worker with it', async () => {
  answers = false;
  const stop = new AbortController();
  const result = checkInBackground(content, { signal: stop.signal });
  expect(workers[0]?.isRunning).toBe(true);
  stop.abort(new Error('The author typed on'));
  await expect(result).rejects.toThrow('The author typed on');
  expect(workers[0]?.isRunning).toBe(false);
});

test('nothing is heard any more once a check is stopped', async () => {
  const stop = new AbortController();
  const heard: number[] = [];
  const check = checkInBackground(content, { signal: stop.signal, onProgress: (n) => heard.push(n) });
  stop.abort();
  await expect(check).rejects.toThrow();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(heard).toEqual([]);
});

test('a check that is stopped before it begins never starts a worker', async () => {
  await expect(checkInBackground(content, { signal: AbortSignal.abort() })).rejects.toThrow();
  expect(workers).toEqual([]);
});

test('a worker that cannot run is an error, not a check without an end', async () => {
  answers = false;
  const result = checkInBackground(content);
  workers[0]?.dispatchEvent(Object.assign(new Event('error'), { message: 'no memory' }));
  await expect(result).rejects.toThrow('no memory');
  expect(workers[0]?.isRunning).toBe(false);
});
