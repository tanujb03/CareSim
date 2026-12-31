// @vitest-environment happy-dom
import type { LibraryItem, Me } from '@caresim/contracts';
import { loadMessages } from '@caresim/lang';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Words } from '../language/words.tsx';
import { library } from './data.ts';
import { Practise } from './practise.tsx';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }));
afterEach(cleanup);

const item = (n: number, more: Partial<LibraryItem>): LibraryItem => ({
  ...{ scenarioId: `s${n}`, title: `Visit ${n}`, languages: ['en', 'hi'], briefing: 'A bath.', open: true },
  ...{ people: [{ name: 'Mr. Joshi', age: 78 }], practise: ['Asks before acting'], ...more },
});

async function open(items: LibraryItem[], language: string) {
  const me = { id: 'me', centreId: 'c', settings: { language } } as unknown as Me;
  const data = new QueryClient();
  data.setQueryDefaults(['library'], { staleTime: Number.POSITIVE_INFINITY });
  data.setQueryData(library(me).queryKey, items);
  render(
    <QueryClientProvider client={data}>
      <Words language="en" messages={await loadMessages('en')}>
        <Practise me={me} />
      </Words>
    </QueryClientProvider>,
  );
  return screen.getAllByRole('listitem').map(({ textContent }) => textContent);
}

test('a door says when it is not in their language yet, and in which it is', async () => {
  const closed = { open: false, whyClosed: 'Free practice is closed.' };
  const rows = await open([item(1, {}), item(2, { languages: ['mr'] }), item(3, closed)], 'mr');
  expect(rows).toEqual([
    'Visit 1Mr. Joshi. Asks before acting.Not in Marathi yet. In English and Hindi.Go in',
    'Visit 2Mr. Joshi. Asks before acting.Go in',
    // Nobody can go in, so the language does not matter.
    'Visit 3Free practice is closed.',
  ]);
});
