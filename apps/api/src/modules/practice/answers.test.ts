import { readFileSync } from 'node:fs';
import type { ScenarioContent } from '@caresim/contracts';
import { findWords, startState, wordsOf } from '@caresim/engine';
import { describe, expect, test } from 'vitest';
import { BATH, TABLET } from '../../test/practice.ts';
import { answersFor, hasAnswers, lastPlaceOf, OTHER_WORDS } from './answers.ts';

// Made-up moments of Marathi visits, with the answers that fit each of them, read one by one. No model is asked here.
type Made = {
  readonly stage: string;
  readonly trust: number;
  /** The secrets he has told before, and those that come out now. */
  readonly told: string[];
  readonly tells: string[];
  readonly seen: string[];
  readonly ending?: string;
  readonly before: { readonly by?: string; readonly text: string }[];
  readonly now: string;
  readonly fits: string[];
};
const MOMENTS: Made[] = JSON.parse(readFileSync(new URL('../../test/marathi-moments.json', import.meta.url), 'utf8'));
const SPOKEN = MOMENTS.filter(({ tells }) => tells.length === 0);
const FEAR = 'fear_of_falling';
const WIFE = 'misses_wife';

const at = ({ stage, told, seen, before, now, ending }: Omit<Made, 'trust' | 'tells' | 'fits'>, content = BATH) =>
  answersFor(content, {
    ...{ language: 'mr', text: now, seen, passes: () => true },
    state: { ...startState(content), stage, facts: told, ...(ending ? { ending } : {}) },
    saidBefore: before.flatMap(({ by, text }) => (by ? [text] : [])),
  });
const plain = { stage: 'refusing', told: [], seen: [], before: [], now: 'हं.' };
const linesOf = (ready: ReturnType<typeof at>) => ready.flatMap(({ lines }) => lines.map(({ text }) => text));

test('a scenario switches them on for one language, by having lines in it', () => {
  expect(['mr', 'hi', 'en', 'xx'].map((language) => hasAnswers(BATH, language))).toEqual([true, false, false, false]);
  expect(hasAnswers(TABLET, 'mr')).toBe(false);
});

describe('INV-19 without a model the first answer fits the moment', () => {
  test.each(SPOKEN)('$stage: $now', (made) => {
    const ready = at(made);
    expect(made.fits).toContain(ready[0]?.id);
    expect(linesOf(ready).length).toBeLessThanOrEqual(20);
    // What he has said already is not among them, and nothing stands there twice.
    const said = made.before.map(({ text }) => text);
    expect(linesOf(ready).filter((line) => said.includes(line))).toEqual([]);
    expect(new Set(linesOf(ready)).size).toBe(linesOf(ready).length);
  });
  test('there are 72 of them, and in most he speaks', () => {
    expect([MOMENTS.length, SPOKEN.length > 65]).toEqual([72, true]);
  });
  test('whatever is heard, alone and in any stage, something fits', () => {
    const silent = BATH.stages.flatMap(({ id: stage }) =>
      BATH.events.flatMap(({ id }) =>
        at({ ...plain, stage, told: stage === 'refusing' ? [] : [FEAR], seen: [id] }).length > 0
          ? []
          : [`${stage} ${id}`],
      ),
    );
    // Nobody can keep a secret to themselves that he has not told.
    expect(silent).toEqual(['refusing failed_to_escalate']);
  });
});

describe('INV-01 a locked secret', () => {
  const guards = (fact: string) =>
    Object.values(BATH.facts.find(({ id }) => id === fact)?.guardTerms ?? {})
      .flat()
      .map(wordsOf);
  const waits = (fact: string) =>
    (BATH.answers ?? []).flatMap(({ id, needs, stages }) => (needs === fact ? [{ id, stages }] : []));

  test.each([FEAR, WIFE])(
    'no answer that waits for %s is offered, nor one with its words, whatever is said and heard',
    (fact) => {
      const told = [FEAR, WIFE].filter((one) => one !== fact);
      const closed = new Set(waits(fact).map(({ id }) => id));
      expect(closed.size).toBeGreaterThan(0);
      const all = Object.values(BATH.text['mr']?.answers ?? {}).flatMap(({ words = [] }) => words);
      const now = all.map((word) => word.replace('*', '')).join(' ');
      for (const { id: stage } of BATH.stages)
        for (const seen of [[], ...BATH.events.map(({ id }) => [id])])
          for (const ready of at({ ...plain, stage, told, seen, now })) {
            expect(closed).not.toContain(ready.id);
            const shown = [ready.about, ...ready.lines.flatMap(({ text, meaning = '' }) => [text, meaning])].map(
              wordsOf,
            );
            expect(guards(fact).filter((term) => shown.some((line) => findWords(line, term) !== undefined))).toEqual(
              [],
            );
          }
    },
  );
  test('that the trainee has guessed it changes nothing in what he may say', () => {
    const guess = { ...plain, now: 'तुम्ही पडलात का?' };
    expect(at({ ...guess, seen: ['named_hidden_fact'] })).toEqual(at(guess));
    const answers = [...(BATH.answers ?? []), { id: 'right', to: ['named_hidden_fact'] }];
    const mr = BATH.text['mr'] ?? {};
    const text = { ...BATH.text, mr: { ...mr, answers: { ...mr.answers, right: { say: ['बरोबर.'] } } } };
    const content: ScenarioContent = { ...BATH, answers, text };
    expect(at({ ...guess, seen: ['named_hidden_fact'] }, content).map(({ id }) => id)).not.toContain('right');
  });
  test('small talk, in which nothing is heard, is not taken for silence', () => {
    const talk = { ...plain, now: 'काल क्रिकेटची मॅच बघितलीत का?' };
    expect(at({ ...talk, seen: ['quiet'] })).toEqual(at(talk));
  });
  test('once it is told, the answers about it are open', () => {
    const ready = at({ ...plain, stage: 'listening', told: [FEAR, WIFE], now: 'सुमनची आठवण येते का?' });
    expect(waits(WIFE).map(({ id }) => id)).toContain(ready[0]?.id);
  });
});

test('the same is not said twice on a visit as long as another line is open', () => {
  const before: Made['before'] = [];
  for (let turn = 0; turn < 8; turn++) {
    const [first] = linesOf(at({ ...plain, before }));
    if (first === undefined) break;
    expect(before.map(({ text }) => text)).not.toContain(first);
    before.push({ by: 'joshi', text: first });
  }
  expect(before.length).toBeGreaterThan(4);
});

/** As if every word that calls an answer up had been said at once. */
const EVERYTHING = Object.values(BATH.text.mr?.answers ?? {})
  .flatMap(({ words = [] }) => words.map((word) => word.replace('*', '')))
  .join(' ');

test('however much fits, twenty lines are offered and no more', () => {
  expect(linesOf(at({ ...plain, now: EVERYTHING }))).toHaveLength(20);
});

test.each([FEAR, WIFE])('INV-01 once %s is told, he no longer evades it', (fact) => {
  const evasive = (BATH.answers ?? []).filter(({ lacks }) => lacks === fact);
  expect(evasive.length).toBeGreaterThan(0);
  const offered = (told: string[]) =>
    evasive.filter(({ id, to = [] }) => {
      const now = (BATH.text.mr?.answers?.[id]?.words ?? []).join(' ').replaceAll('*', '');
      const seen = to.slice(0, 1);
      return BATH.stages.some(({ id: stage }) => at({ ...plain, stage, told, seen, now }).some((one) => one.id === id));
    });
  expect([offered([]), offered([fact])]).toEqual([evasive, []]);
});

test('a line that may not be said is not offered, and the next one comes', () => {
  const [first, second] = linesOf(at(plain));
  const passes = (line: string) => line !== first;
  const state = { ...startState(BATH), stage: plain.stage };
  const ready = answersFor(BATH, { language: 'mr', state, seen: [], text: plain.now, saidBefore: [], passes });
  expect(linesOf(ready)[0]).toBe(second);
});

describe('the words that call an answer up', () => {
  const STEMS = Object.values(BATH.text['mr']?.answers ?? {}).flatMap(({ words = [] }) =>
    words.filter((one) => one.endsWith('*')),
  );
  const isIn = (said: string, word: string) => lastPlaceOf(wordsOf(said), word) >= 0;
  test('a word with “*” has four letters or more, takes an ending, and is found neither inside another word nor cut short', () => {
    for (const stem of new Set(STEMS)) {
      const word = stem.slice(0, -1);
      expect([...word].length, stem).toBeGreaterThanOrEqual(4);
      expect([isIn(word, stem), isIn(`${word}साठी`, stem)], stem).toEqual([true, true]);
      expect([isIn(`अ${word}`, stem), isIn([...word].slice(0, -1).join(''), stem)], stem).toEqual([false, false]);
    }
  });
  test('words that only begin like one of them are not taken for it', () => {
    for (const other of OTHER_WORDS) {
      expect(
        STEMS.some((stem) => other.startsWith(stem.slice(0, -1))),
        other,
      ).toBe(true);
      expect(
        STEMS.filter((stem) => isIn(other, stem)),
        other,
      ).toEqual([]);
    }
  });
  test('any other word matches only as a whole', () => {
    expect([isIn('बसा', 'बस'), isIn('वयस्कर', 'वय'), isIn('तुमचं वय किती?', 'वय')]).toEqual([false, false, true]);
    expect([isIn('परत येऊ का', 'परत येऊ'), isIn('येऊ परत', 'परत येऊ'), isIn('बसा', '*')]).toEqual([true, false, false]);
  });
});
