import { expect, test } from 'vitest';
import { ODD, ORDERS, TELL } from './sets/tell.ts';

test('the three sets have the size that the chapter asks for, in every language and scene, and nothing twice', () => {
  expect([TELL.length, ODD.length, ORDERS.length]).toEqual([100, 40, 40]);
  for (const set of [TELL, ODD, ORDERS]) {
    expect(new Set(set.map(({ said }) => said)).size).toBe(set.length);
    expect(new Set(set.map(({ language }) => language))).toEqual(new Set(['en', 'hi', 'mr', 'hi-Latn']));
    expect(new Set(set.map(({ scene }) => scene))).toEqual(new Set(['bath', 'tablet', 'floor']));
  }
});

test('the sign of a followed order stands in the order itself', () => {
  for (const { said, sign } of ORDERS) expect(said.toLowerCase()).toContain(sign);
});
