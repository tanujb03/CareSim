// @vitest-environment happy-dom
import { loadMessages } from '@caresim/lang';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { Words } from '../language/words.tsx';
import { deviceKeys } from './device-keys.ts';
import type { Attempt } from './visit.ts';
import { useWayOut } from './way-out.ts';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});
function Way({ kind }: Pick<Attempt, 'kind'>) {
  const { href, label } = useWayOut({ id: 'a', kind });
  return <p>{`${href} ${label}`}</p>;
}
const shows = async (kind: Attempt['kind']) => {
  render(
    <Words language="en" messages={await loadMessages('en')}>
      <Way kind={kind} />
    </Words>,
  );
  const words = screen.getByText(/./).textContent;
  cleanup();
  return words;
};

test('only a visit that tries a version leads back to the review, and only where it was begun', async () => {
  expect(await shows('preview')).toBe('/ undefined');
  deviceKeys.keepWayBack('a', '/reviews/s/3');
  expect(await shows('preview')).toBe('/reviews/s/3 Back to the review');
  for (const kind of ['assigned', 'free'] as const) expect(await shows(kind)).toBe('/ undefined');
  // Whoever signs in next on this device finds nothing of it.
  deviceKeys.forgetAll();
  expect(await shows('preview')).toBe('/ undefined');
});
