// @vitest-environment happy-dom
import { loadMessages } from '@caresim/lang';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Words } from '../language/words.tsx';
import { After } from './after.tsx';
import type { Attempt } from './visit.ts';

vi.mock('@caresim/scene', () => ({ Room: () => null, warmthOf: (mood: number) => mood }));
afterEach(cleanup);

const LINE = 'आज नहीं। पर आप फिर आइए।';
const ATTEMPT: Attempt = {
  ...{ id: 'a', kind: 'free', mode: 'guided', status: 'completed', n: 4, language: 'hi', mood: 2, cue: 'wary' },
  ...{ description: 'He looks away.', spokenTurns: 4, briefing: 'A bath.', turns: [] },
  opening: { text: 'No bath.', cue: 'wary' },
  scene: { room: 'joshi_room', figures: ['joshi'], people: [{ id: 'joshi', name: 'Mr. Joshi' }] },
};

test.each<[string, Partial<Attempt>, string, string | null]>([
  ['the sentence of the ending itself, in the language of the visit', { ending: LINE }, LINE, 'hi'],
  ['also when they finished it, or used every turn', { ending: LINE, spokenTurns: 30 }, LINE, 'hi'],
  ['the scenario ended it, and its sentence has not come yet', { endedAs: 'poor' }, 'The visit ends here.', null],
  ['they finished it', {}, 'You ended the visit here.', null],
  ['every turn was used', { spokenTurns: 30 }, 'The visit ends here.', null],
  ['given up, or ended by itself', { status: 'abandoned' }, 'The visit ends here.', null],
])('how it ended: %s', async (_, more, words, language) => {
  render(
    <Words language="en" messages={await loadMessages('en')}>
      <After attempt={{ ...ATTEMPT, ...more }} />
    </Words>,
  );
  const heading = screen.getByRole('heading', { level: 1 });
  expect([heading.textContent, heading.getAttribute('lang')]).toEqual([words, language]);
});
