import { masked } from '@caresim/contracts';
import { findQuote } from '@caresim/engine';
import { expect, test } from 'vitest';

// What is hidden, and what is not, is tested in packages/contracts.

test('what is hidden is no word that could be a quote', () => {
  const text = masked('मेरा नंबर ९८२००१२३४५, asha@example.org');
  expect(findQuote(text, '•••••')).toBeUndefined();
  expect(findQuote(text, 'मेरा नंबर')).toBe(0);
});
