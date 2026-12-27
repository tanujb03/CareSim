import { expect, test } from 'vitest';
import { soundsLike } from './name-key.ts';

// nameKey itself is tested with the search that uses it, in apps/api.

test.for([
  ['Asha', 'आशा'],
  ['Joshi', 'जोशी'],
  ['Pawar', 'पवार'],
  ['Deshmukh', 'देशमुख'],
  ['Kavita', 'कविता'],
  ['Aditya', 'आदित्य'],
] as const)('%s and %s are one name', ([latin, indic]) => {
  expect(soundsLike(latin, indic)).toBe(true);
  expect(soundsLike(indic, latin)).toBe(true);
});

test.for([
  ['Kala', 'कल'],
  ['Asha', 'as'],
  ['Asha', 'इस'],
  ['Mane', 'मन'],
] as const)('%s and %s are not', ([one, other]) => expect(soundsLike(one, other)).toBe(false));
