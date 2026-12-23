import { expect, test } from 'vitest';
import { apiStatusText } from './index.ts';

test('says whether the API is answering', () => {
  expect(apiStatusText(true)).toBe('The API is answering.');
  expect(apiStatusText(false)).toBe('The API is not answering.');
});
