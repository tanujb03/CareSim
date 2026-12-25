import { CheckReport, ScenarioContent } from '@caresim/contracts';
import { checkScenario } from '@caresim/engine';
import { expect, test } from 'vitest';
import { checkInThread } from './check.ts';

/** A visit with as many situations as there are ways to have heard some of these events: 2 to the power of their number. */
function visit(events: number): ScenarioContent {
  const ids = Array.from({ length: events }, (_, i) => `own_${i}`);
  return {
    meta: { topics: [], safetyCritical: false },
    criteria: [],
    characters: [],
    facts: [],
    vars: [{ id: 'trust', start: 3 }],
    stages: [{ id: 'door' }],
    events: ids.map((id) => ({ id, group: 'good', own: true })),
    rules: ids.map((id) => ({ id, on: id, do: [{ flag: 'repairOffered' }], once: true })),
    endings: [],
    rubric: [],
    perception: [],
    hints: [],
    text: {},
  };
}

test('the answer is that of the engine, with the time it took', async () => {
  const heard: number[] = [];
  const { ms, ...result } = await checkInThread(visit(12), { approved: ['en'], onProgress: (n) => heard.push(n) });
  expect(result).toEqual(checkScenario(visit(12), ['en']));
  expect(result.size).toBe(4096);
  expect(ms).toBeGreaterThan(0);
  expect(heard.length).toBeGreaterThan(2);
  expect(heard.at(-1)).toBe(4096);
});

test('without the rules that lead nowhere, it is a CheckReport of the contract', async () => {
  const content = visit(3);
  expect(ScenarioContent.safeParse(content).success).toBe(true);
  const { broken, ...report } = await checkInThread(content);
  expect(broken).toEqual([]);
  expect(CheckReport.parse(report).findings.length).toBeGreaterThan(3);
});

test('other work goes on while a scenario of the largest size is walked', { timeout: 60_000 }, async () => {
  let longest = 0;
  let last = performance.now();
  const beat = setInterval(() => {
    longest = Math.max(longest, performance.now() - last);
    last = performance.now();
  }, 5);
  const result = await checkInThread(visit(17));
  clearInterval(beat);
  expect(result.findings[0]?.code).toBe('TOO_COMPLEX');
  // On this thread the same work takes far longer than that.
  expect(longest).toBeLessThan(result.ms / 2);
});

test('a check can be stopped while it runs', async () => {
  const stop = new AbortController();
  let heard = 0;
  const onProgress = () => {
    heard++;
    stop.abort(new Error('Too late'));
  };
  await expect(checkInThread(visit(17), { signal: stop.signal, onProgress })).rejects.toThrow('Too late');
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(heard).toBe(1);
});

test('a check that is stopped before it begins never starts', async () => {
  await expect(checkInThread(visit(1), { signal: AbortSignal.abort() })).rejects.toThrow('aborted');
});

test('an error in whoever listens to the progress ends the check, and nothing else', async () => {
  const onProgress = () => {
    throw new Error('The stream is closed');
  };
  await expect(checkInThread(visit(12), { onProgress })).rejects.toThrow('The stream is closed');
});

test('a scenario that breaks the checker is an error, not a request without an end', async () => {
  const content = { ...visit(1), stages: undefined } as unknown as ScenarioContent;
  await expect(checkInThread(content)).rejects.toThrow();
});
