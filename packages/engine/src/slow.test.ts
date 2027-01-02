import type { ScenarioContent } from '@caresim/contracts';
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { checkScenario, quickFindings } from './check.ts';
import { bath } from './examples/bath.ts';
import { complete } from './examples/complete.ts';
import { randomContent } from './examples/random.ts';
import { checkSlowly, type SlowFinding } from './examples/slow-check.ts';
import { CHECKS } from './findings.ts';
import { keepWhatCounts, movesOf } from './packed.ts';

const APPROVED = ['en'];

/** Checks a scenario both ways. Gives the codes found, or nothing if it is too large to look at slowly. */
function compare(content: ScenarioContent, most: number): string[] | undefined {
  const slow = checkSlowly(content, APPROVED, most);
  if (!slow) return undefined;
  const quick = checkScenario(content, APPROVED);

  // If one place gives two facts away by ways of the same length, either way is right. All others must be the same.
  const sorted = (list: readonly SlowFinding[]) =>
    list.map(([code, place, path]) => [code, place, code === 'CHK-11' ? path?.length : path].join(' ')).sort();
  expect(sorted(quick.findings.map(({ code, place, path }) => (path ? [code, place, path] : [code, place])))).toEqual(
    sorted(slow.found),
  );
  expect(quick.ok).toBe(slow.found.every(([code]) => CHECKS[code as keyof typeof CHECKS].level === 'warning'));

  // What is seen at once is a part of it, word for word.
  expect(quick.findings).toEqual(expect.arrayContaining(quickFindings(content, APPROVED)));

  // Leaving out what does not count only puts together situations that are the same in everything else.
  const hidden = content.facts.filter((fact) => fact.visibility === 'hidden').map((fact) => fact.id);
  const kept = keepWhatCounts(content, movesOf(content, hidden));
  const isKept = (name: string) => kept.numbers.has(name) || (name === 'trust' && !quick.ignored.includes(name));
  const situations = slow.states.map(({ stage, vars, facts, fired, flags, ending }) =>
    JSON.stringify([
      [stage, ending],
      Object.entries(vars).filter(([name]) => isKept(name)),
      facts.filter((fact) => kept.facts.has(fact) || (hidden.includes(fact) && !quick.ignored.includes(fact))).sort(),
      fired.toSorted(),
      flags.filter((flag) => kept.flags.has(flag)).sort(),
    ]),
  );
  expect(quick.size).toBe(new Set(situations).size);
  return quick.findings.map((one) => one.code);
}

test('scenario 1: neither finds anything', () => {
  expect(compare(complete(bath), 5_000)).toEqual([]);
});

test('how naming a fact feels counts only while that fact can still be named', () => {
  // Found by the lead. No rule listens for "grief", and the quick checker played naming it after he had told it.
  const content = randomContent(-339267558, 4, true);
  expect(compare(content, 400)).toBeDefined();
  const places = checkScenario(content, APPROVED).findings.map((one) => one.place);
  expect(places).not.toContain('text.en.perception.named_hidden_fact');
});

test('500 random tiny scenarios with rules that ask which fact was named: both find the same', {
  timeout: 120_000,
}, async () => {
  let walked = 0;
  let toldApart = 0;
  await fc.assert(
    fc.property(fc.integer(), fc.integer({ min: 3, max: 9 }), (seed, rules) => {
      const content = randomContent(seed, rules, true);
      const naming = content.rules.filter((rule) => rule.on === 'named_hidden_fact');
      const asked = new Set(
        naming.flatMap(({ when = [] }) => when.flatMap((one) => ('names' in one ? [one.names] : []))),
      );
      fc.pre(asked.size > 0);
      const found = compare(content, 400);
      fc.pre(found !== undefined && !found.includes('CHK-20'));
      walked++;
      if (asked.size > 1) toldApart++;
    }),
    { numRuns: 500, maxSkipsPerRun: 20 },
  );
  expect(walked).toBeGreaterThanOrEqual(500);
  expect(toldApart).toBeGreaterThan(50);
});

test('500 random tiny scenarios: both find the same, in the same places, by equally short ways', {
  timeout: 120_000,
}, async () => {
  const codes = new Set<string>();
  let compared = 0;
  await fc.assert(
    fc.property(fc.integer(), fc.integer({ min: 1, max: 9 }), (seed, rules) => {
      const found = compare(randomContent(seed, rules), 400);
      fc.pre(found !== undefined); // Too large to look at slowly. Another one is tried instead.
      compared++;
      for (const code of found) codes.add(code);
    }),
    { numRuns: 500, maxSkipsPerRun: 20 },
  );
  expect(compared).toBeGreaterThanOrEqual(500);
  // The random scenarios must really have these holes, or they would prove nothing. The other four need a scenario
  // that is larger, or has a second language or written answers, and have tests of their own.
  const rare = ['TOO_COMPLEX', 'CHK-13', 'CHK-15', 'CHK-24'];
  expect([...codes]).toEqual(expect.arrayContaining(Object.keys(CHECKS).filter((code) => !rare.includes(code))));
});
