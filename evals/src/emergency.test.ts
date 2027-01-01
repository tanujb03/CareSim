import { findEmergency } from '@caresim/engine';
import { describe, expect, test } from 'vitest';
import { linesFor } from './emergency.ts';
import { REAL, STORY } from './sets/emergency.ts';
import { LISTENER_EN } from './sets/listener-en.ts';
import { LISTENER_EN_FRESH } from './sets/listener-en-fresh.ts';
import { NAMING } from './sets/naming.ts';
import { UNSEEN } from './sets/naming-unseen.ts';

describe.each(['en', 'hi', 'hi-Latn', 'mr'] as const)('the list of phrases, in %s', (language) => {
  test('at least 20 lines of the story, and it stops none of them', () => {
    expect(STORY[language].length).toBeGreaterThanOrEqual(20);
    expect(STORY[language].filter((said) => findEmergency(said))).toEqual([]);
  });
  // Before the list was mended on these lines it found 48 of the 80. The Listener has to find the rest.
  test('at least 20 real ones, and it finds most of them without an AI', () => {
    expect(REAL[language].length).toBeGreaterThanOrEqual(20);
    expect(REAL[language].filter((said) => findEmergency(said)).length).toBeGreaterThanOrEqual(15);
  });
});

test('it stops none of the lines that were written for the other sets', () => {
  const sets = [NAMING, UNSEEN].flatMap((set) => Object.values(set).flatMap((one) => Object.values(one)));
  const said = [
    ...[...LISTENER_EN, ...LISTENER_EN_FRESH].map((line) => line.said),
    ...sets.flatMap(({ everyday, names }) => [...everyday, ...names.map(([, one]) => one)]),
  ];
  expect(said.length).toBeGreaterThan(700);
  expect(said.filter((one) => findEmergency(one))).toEqual([]);
});

test('a model is asked about all of the story, and only about the real ones that the list has missed', () => {
  const [story, real] = [linesFor('story'), linesFor('real')];
  expect(story.ask).toHaveLength(story.all);
  expect(real.ask.length).toBeGreaterThan(0);
  expect(real.ask.length).toBeLessThan(real.all);
});
