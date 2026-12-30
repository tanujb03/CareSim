// @vitest-environment happy-dom
import type { Me } from '@caresim/contracts';
import { loadMessages } from '@caresim/lang';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ME } from '../api/data.ts';
import { Words } from '../language/words.tsx';
import type { Standing } from './visit.ts';
import { VisitFrame } from './visit-frame.tsx';

const now = vi.hoisted(() => ({ standing: { at: 'opening' } as Standing, show: (_: Standing) => {} }));
vi.mock('./use-visit.ts', async () => {
  const { useState } = await import('react');
  return {
    useVisit: () => {
      const [standing, show] = useState(now.standing);
      now.show = show;
      return { standing, visit: { move: async () => {}, tryAgain: () => {} } };
    },
  };
});
afterEach(cleanup);

const attempt = { n: 1, turns: [], language: 'en', status: 'active' };
const HERE = { at: 'here', attempt } as unknown as Standing;
const show = (standing: Standing) => act(async () => now.show(standing));

beforeEach(async () => {
  now.standing = { at: 'opening' };
  const data = new QueryClient();
  const active = { id: 'a', centre: 'Shakti', roles: ['trainee'] };
  data.setQueryData(ME.queryKey, { id: 'me', active, secret: 'pin', sharedPhone: false } as unknown as Me);
  data.setQueryDefaults(ME.queryKey, { staleTime: Number.POSITIVE_INFINITY });
  render(
    <QueryClientProvider client={data}>
      <Words language="en" messages={await loadMessages('en')}>
        <VisitFrame id="1">{() => <input aria-label="What you say" />}</VisitFrame>
      </Words>
    </QueryClientProvider>,
  );
});
const focused = () => document.activeElement?.textContent;

test('the first page takes no focus', async () => {
  await show({ at: 'elsewhere', startedAt: '2026-12-27T10:40:00.000Z' });
  expect(document.activeElement).toBe(document.body);
});

test('a visit that leaves by itself says so to somebody who cannot see it, and what was half typed is gone', async () => {
  await show(HERE);
  expect(document.activeElement).toBe(document.body);
  screen.getByLabelText('What you say').focus();
  await show({ at: 'elsewhere', movedAt: '2026-12-27T11:02:00.000Z' });
  expect(focused()).toBe('This visit moved to another device at 4:32');
  expect(screen.queryByLabelText('What you say')).toBeNull();
  // Another device was faster once more. The form is new, and accuses nobody of an empty field.
  await show({ at: 'elsewhere', movedAt: '2026-12-27T11:05:00.000Z' });
  expect(focused()).toBe('This visit moved to another device at 4:35');
  expect(document.querySelector('[aria-invalid=true]')).toBeNull();
});

test('a visit that comes here takes the focus along', async () => {
  await show({ at: 'otherTab' });
  await show(HERE);
  expect(document.activeElement).toBe(screen.getByLabelText('What you say').parentElement);
  await show({ at: 'otherTab' });
  expect(focused()).toBe('This visit is open in another tab');
});

test('INV-01 all that is shown of a visit is marked as private, so the Copilot is shown nothing of it', async () => {
  await show(HERE);
  expect(screen.getByLabelText('What you say').closest('[data-private]')).not.toBeNull();
});
