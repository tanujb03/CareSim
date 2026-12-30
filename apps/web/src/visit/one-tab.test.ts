import { afterEach, expect, test, vi } from 'vitest';
import { takeTab } from './one-tab.ts';

afterEach(() => vi.unstubAllGlobals());

/** The lock of a browser, as far as we use it: one holder for each name, and the others wait in line. */
function withLocks() {
  const lines = new Map<string, (() => void)[]>();
  const request = (name: string, { signal }: { signal: AbortSignal }, held: () => Promise<void> | undefined) =>
    new Promise<void>((resolve, reject) => {
      const line = lines.get(name) ?? [];
      lines.set(name, line);
      let isHeld = false;
      const go = async () => {
        isHeld = true;
        await held();
        line.shift();
        line[0]?.();
        resolve();
      };
      signal.addEventListener('abort', () => {
        if (isHeld) return;
        line.splice(line.indexOf(go), 1);
        reject(new DOMException('', 'AbortError'));
      });
      line.push(go);
      if (line.length === 1) queueMicrotask(go);
    });
  vi.stubGlobal('navigator', { locks: { request } });
  return lines;
}
const soon = () => new Promise((later) => setTimeout(later, 0));

test('INV-07 one tab has a visit. The next one waits, and gets it as soon as the first lets go', async () => {
  withLocks();
  const has: string[] = [];
  const leave = takeTab('one', () => has.push('first'));
  takeTab('one', () => has.push('copy'));
  takeTab('two', () => has.push('another visit'));
  await soon();
  expect(has).toEqual(['first', 'another visit']);
  leave();
  await soon();
  expect(has).toEqual(['first', 'another visit', 'copy']);
});

test('INV-07 whoever stops waiting never gets it, and stands in nobody’s way', async () => {
  const lines = withLocks();
  const has: string[] = [];
  const leave = takeTab('one', () => has.push('first'));
  const stopWaiting = takeTab('one', () => has.push('second'));
  takeTab('one', () => has.push('third'));
  await soon();
  stopWaiting();
  leave();
  await soon();
  expect(has).toEqual(['first', 'third']);
  expect([...lines.keys()]).toEqual(['caresim.visit.one']);
});

test('given up before it was there: it never acts', async () => {
  withLocks();
  const held = vi.fn();
  takeTab('one', held)();
  await soon();
  expect(held).not.toHaveBeenCalled();
});

test('a browser without locks: the server alone decides', async () => {
  vi.stubGlobal('navigator', {});
  const held = vi.fn();
  takeTab('one', held);
  await soon();
  expect(held).toHaveBeenCalledOnce();
});
