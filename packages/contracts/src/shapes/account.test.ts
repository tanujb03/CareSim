import { expect, test } from 'vitest';
import { isEasyPin, secretFor } from './account.ts';

test.each(['000000', '123456', '234567', '890123', '987654', '210987', '121212', '909090', '123123', '007007'])(
  '%s is easy to guess',
  (pin) => expect(isEasyPin(pin)).toBe(true),
);
test.each(['482915', '112233', '123457', '135791', '100000', '246802'])('%s is not one of the obvious ones', (pin) =>
  expect(isEasyPin(pin)).toBe(false),
);
test('few PINs are refused, so choosing stays easy', () => {
  const all = Array.from({ length: 1_000_000 }, (_, n) => String(n).padStart(6, '0'));
  // 10 with one digit; 20 runs; 90 more pairs; 990 more threes.
  expect(all.filter(isEasyPin)).toHaveLength(1110);
});
test('an ID goes with a PIN and an email with a password', () => {
  expect(secretFor('SHAKTI-0417').safeParse('482915').success).toBe(true);
  expect(secretFor('SHAKTI-0417').safeParse('a long password').success).toBe(false);
  expect(secretFor('kavita@example.org').safeParse('482915').success).toBe(false);
  expect(secretFor('kavita@example.org').safeParse('a long password').success).toBe(true);
});
