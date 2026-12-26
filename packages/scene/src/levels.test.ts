// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest';
import { begin, Judge, type Level, remember } from './levels.ts';

/** Lets time pass at this many pictures a second, and lists the levels it went to. */
function run(judge: Judge, speed: number, seconds: number, from = 1000) {
  const seen: Level[] = [];
  for (let i = 0; i <= speed * seconds; i++) {
    const next = judge.frame(from + (i * 1000) / speed);
    if (next) seen.push(next);
  }
  return seen;
}

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

test('two seconds decide: a fast laptop gets High, a fast phone Medium, a slow device still pictures', () => {
  expect(run(new Judge('medium', true, true), 60, 2.1)).toEqual(['high']);
  expect(run(new Judge('medium', true, false), 89, 2.1)).toEqual([]);
  expect(run(new Judge('medium', true, true), 45, 2.1)).toEqual([]);
  expect(run(new Judge('medium', true, true), 20, 2.2)).toEqual(['low']);
});

test('slow pictures for two seconds lower it by one step, and it never goes up again by itself', () => {
  const judge = new Judge('high', false, true);
  expect(run(judge, 25, 1.5)).toEqual([]);
  judge.again();
  expect(run(judge, 25, 2.1, 10_000)).toEqual(['medium']);
  expect(run(judge, 60, 20, 20_000)).toEqual([]);
  expect(run(judge, 12, 2.5, 50_000)).toEqual(['low']);
  expect(run(judge, 60, 20, 60_000)).toEqual([]);
});

test('time spent on another page does not count as slow', () => {
  const judge = new Judge('medium', false, true);
  for (let i = 0; i < 20; i++) expect(judge.frame(1000 + i * 5000)).toBeUndefined();
});

test('INV-19 without 3D, with data saver or by choice it begins with still pictures', () => {
  expect(begin('auto', false)).toEqual({ level: 'low', choosing: false });
  expect(begin('high', false).level).toBe('low');
  expect(begin('low', true).level).toBe('low');
  vi.stubGlobal('navigator', { connection: { saveData: true } });
  expect(begin('auto', true).level).toBe('low');
  // Somebody who chose a level themselves gets it.
  expect(begin('high', true)).toEqual({ level: 'high', choosing: false });
});

test('a level that was lowered is remembered, but not against a choice', () => {
  expect(begin('auto', true)).toEqual({ level: 'medium', choosing: true });
  remember('low');
  expect(begin('auto', true)).toEqual({ level: 'low', choosing: false });
  expect(begin('medium', true).level).toBe('medium');
});
