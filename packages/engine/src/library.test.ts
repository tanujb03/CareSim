import { describe, expect, test } from 'vitest';
import { bath } from './examples/bath.ts';
import { betterEvents, COUNTERPARTS, LIBRARY } from './library.ts';

const all: string[] = Object.values(LIBRARY).flat();
const good: string[] = [...LIBRARY.good, ...LIBRARY.body];

describe('the shared event library', () => {
  test('37 events, each in one group', () => {
    expect(all).toHaveLength(37);
    expect(new Set(all).size).toBe(37);
  });
  test('names are short names of the contract', () => {
    expect(all.filter((id) => !/^[a-z][a-z0-9_]{0,59}$/.test(id))).toEqual([]);
  });
  test('the bath scenario takes its events from it, each in the same group', () => {
    for (const { id, group } of bath.events) expect(LIBRARY[group], id).toContain(id);
  });
});

describe('counterparts', () => {
  test.each([...LIBRARY.poor, ...LIBRARY.unsafe])('%s has a better event', (event) => {
    expect(betterEvents(bath, event).length).toBeGreaterThan(0);
  });
  test('what is better is always a good or a body event', () => {
    expect(
      Object.values(COUNTERPARTS)
        .flat()
        .filter((id) => !good.includes(id)),
    ).toEqual([]);
  });
  test('nothing is better than a good event', () => {
    expect(good.filter((event) => betterEvents(bath, event).length > 0)).toEqual([]);
  });
  test('leaving is only a mistake when it led to a "partial" ending', () => {
    expect(betterEvents(bath, 'offered_to_return_later', 'partial')).toEqual(['acknowledged_feeling']);
    expect(betterEvents(bath, 'offered_to_return_later', 'good')).toEqual([]);
    expect(betterEvents(bath, 'offered_to_return_later')).toEqual([]);
  });
  test("an author's own event says it itself; one from the library goes by the table", () => {
    const events = [
      { id: 'shouted', group: 'poor' as const, own: true, better: ['gave_time'] },
      { id: 'sighed', group: 'poor' as const, own: true },
      { id: 'commanded', group: 'poor' as const, own: false, better: [] },
    ];
    expect(betterEvents({ events }, 'shouted')).toEqual(['gave_time']);
    expect(betterEvents({ events }, 'sighed')).toEqual([]);
    expect(betterEvents({ events }, 'commanded')).toEqual(['asked_permission', 'offered_choice']);
    const claimed = [{ id: 'commanded', group: 'good' as const, own: true, better: ['rushed'] }];
    expect(betterEvents({ events: claimed }, 'commanded')).toEqual(['asked_permission', 'offered_choice']);
  });
  test('an unknown event has none, whatever it is called', () => {
    expect(betterEvents(bath, 'constructor')).toEqual([]);
  });
});
