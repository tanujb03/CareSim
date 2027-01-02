import { readFileSync } from 'node:fs';
import { ScenarioContent } from '@caresim/contracts';
import { expect, test } from 'vitest';
import * as edits from './edits.ts';
import { GROUPS, isMissing, languagesOf, linesOf, wordsAt } from './lines.ts';

const bath = ScenarioContent.parse(
  JSON.parse(readFileSync(new URL('../../../../content/scenarios/bath.json', import.meta.url), 'utf8')).content,
);
const missing = (content: ScenarioContent, language: string) =>
  GROUPS.flatMap((group) => linesOf(content, group)).filter((line) => isMissing(content, language, line));

test('the finished scenario has no line missing in any of its languages', () => {
  expect(languagesOf(bath).sort()).toEqual(['en', 'hi', 'mr']);
  for (const language of ['en', 'hi', 'mr']) expect(missing(bath, language).map(({ path }) => path)).toEqual([]);
});

test('every line that another language can miss is on the page', () => {
  // What is read by a model or an author alone is written in English only, as the API counts it.
  const alone = new Set(['persona', 'direction', 'meaning', 'facts', 'rubric', 'answers']);
  const places = (value: unknown, path: string[] = []): string[] =>
    typeof value !== 'object' || value === null || Array.isArray(value)
      ? [path.join('.')]
      : Object.entries(value).flatMap(([name, one]) => (alone.has(name) ? [] : places(one, [...path, name])));
  const shown = GROUPS.flatMap((group) => linesOf(bath, group)).map(({ path }) => path.join('.'));
  expect(places(bath.text.en).filter((place) => !shown.includes(place))).toEqual([]);
});

test('a line taken out is missing, and a new language misses all that English has', () => {
  const without = edits.set(['text', 'mr', 'stages', 'willing', 'fallback'], undefined)(bath);
  const [line] = missing(without, 'mr');
  expect(line?.path).toEqual(['stages', 'willing', 'fallback']);
  expect(line && wordsAt(bath, 'en', line).split('\n')[0]).toBe('All right. Go slowly, child.');
  expect(missing(bath, 'hi-Latn').length).toBeGreaterThan(50);
});
