import { readFileSync } from 'node:fs';
import { patientMessages } from '@caresim/ai';
import { ScenarioContent } from '@caresim/contracts';
import { findWords, playEvent, playTurn, type State, startState, wordsOf } from '@caresim/engine';
import { LANGUAGES, type Language } from '@caresim/lang';
import { describe, expect, test } from 'vitest';
import { speakerOf, whatHeKnows } from './patient.ts';
import { preparedLine } from './view.ts';

const read = (name: string) => {
  const file = new URL(`../../../../../content/scenarios/${name}.json`, import.meta.url);
  return ScenarioContent.parse(JSON.parse(readFileSync(file, 'utf8')).content);
};
const SCENARIOS = ['bath', 'tablet', 'floor'].map((name) => ({ name, content: read(name) }));
const VISITS = 150;

type Moment = { state: State; seen: string[]; toldBefore: readonly string[] };
/**
 * Every moment of many made-up visits, each different one once: any event may follow any other. The same each time.
 * Two moments are the same if a request could not tell them apart.
 */
function* moments(content: ScenarioContent): Generator<Moment> {
  let seed = 7;
  const oneOf = <T>(list: readonly T[]): T | undefined => {
    seed = (seed * 48271) % 2147483647;
    return list[seed % list.length];
  };
  const secrets = content.facts.filter((fact) => fact.visibility === 'hidden').map(({ id }) => id);
  const had = new Set<string>();
  const isNew = ({ stage, facts, vars, ending }: State, event = '', told: readonly string[] = []) => {
    const moment = JSON.stringify([stage, facts.toSorted(), vars.trust, ending !== undefined, event, told.length]);
    return !had.has(moment) && had.add(moment);
  };
  for (let visit = 0; visit < VISITS; visit++) {
    let state = startState(content);
    if (isNew(state)) yield { state, seen: [], toldBefore: [] };
    for (let turn = 0; turn < 30 && state.ending === undefined; turn++) {
      const event = oneOf(content.events)?.id ?? '';
      const fact = event === 'named_hidden_fact' ? oneOf(secrets) : undefined;
      const played = playEvent(content, state, event, fact);
      if (!played.ok) throw new Error('The rules do not settle');
      const toldBefore = state.facts;
      state = played.state;
      if (isNew(state, event, toldBefore)) yield { state, seen: [event], toldBefore };
    }
  }
}
const lockedIn = ({ facts }: ScenarioContent, state: State) =>
  facts.filter(({ id, visibility }) => visibility === 'hidden' && !state.facts.includes(id));

async function requestFor(content: ScenarioContent, { state, seen, toldBefore }: Moment, speaker: string) {
  const more = { language: 'en' as const, speaker, seen, toldBefore, lines: [], closing: state.ending !== undefined };
  const speaking = whatHeKnows(content, state, more);
  return { speaking, text: (await patientMessages(speaking)).map((one) => one.content).join('\n') };
}

describe.each(SCENARIOS)('the request to the person in "$name"', ({ content }) => {
  test('INV-01 on every turn it holds no locked fact and no word that would give one away', async () => {
    const termsOf = new Map(
      content.facts.map(({ id, guardTerms }) => [
        id,
        Object.values(guardTerms ?? {}).flatMap((terms) => terms.map((term) => wordsOf(term))),
      ]),
    );
    const seenLocked = new Set<number>();
    for (const moment of moments(content)) {
      const { state } = moment;
      const locked = lockedIn(content, state);
      seenLocked.add(locked.length);
      for (const { id: speaker } of content.characters) {
        const { text } = await requestFor(content, moment, speaker);
        const said = wordsOf(text);
        const given = locked.flatMap(({ id }) => [
          ...(text.includes(content.text.en?.facts?.[id]?.fact ?? id) ? [`the fact ${id}`] : []),
          ...(text.includes(id) ? [`the ID ${id}`] : []),
          ...(termsOf.get(id) ?? [])
            .filter((term) => findWords(said, term) !== undefined)
            .map((term) => `${id} in ${state.stage}: ${term.join(' ')}`),
        ]);
        expect(given).toEqual([]);
      }
    }
    // The visits really go from every secret kept to several told.
    expect(seenLocked.size).toBeGreaterThan(1);
  });

  test('INV-01 nothing else of a scenario gets in: no goal, rubric, score, hint, ending or reason', async () => {
    // Every word of the scenario is marked with the place where it stands.
    const mark = (value: unknown, place: string): unknown => {
      if (typeof value === 'string') return `[${place}]`;
      if (Array.isArray(value)) return value.map((one) => mark(one, place));
      if (value === null || typeof value !== 'object') return value;
      return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, mark(inner, `${place}.${key}`)]));
    };
    const marked = { ...content, text: mark(content.text, 'text') as ScenarioContent['text'] };
    const allowed = /^\[text\.en\.(characters\.\w+\.(name|persona)|facts\.\w+\.(fact|tell)|stages\.\w+\.direction)\]$/;
    const places = new Set<string>();
    for (const moment of moments(marked)) {
      const locked = lockedIn(content, moment.state).map(({ id }) => `[text.en.facts.${id}.fact]`);
      for (const { id: speaker } of content.characters) {
        const { text, speaking } = await requestFor(marked, moment, speaker);
        for (const [place] of text.matchAll(/\[text\.[\w.-]+\]/g)) places.add(place);
        expect(locked.filter((one) => text.includes(one))).toEqual([]);
        expect(speaking.seen).not.toContain('named hidden fact');
        for (const { id } of content.criteria) expect(text).not.toContain(id);
      }
    }
    expect([...places].filter((place) => !allowed.test(place))).toEqual([]);
    expect(places.size).toBeGreaterThan(5);
  });
});

describe('two people in the room', () => {
  const content = read('tablet');
  /** Each event is a turn of its own. Who answers the last one, and what they are given. */
  const answers = async (...events: string[]) => {
    let state = startState(content);
    let ran: string[] = [];
    let toldBefore: readonly string[] = [];
    for (const event of events) {
      const played = playTurn(content, state, [{ event, from: 'words', quote: 'x', at: 0, certainty: 'clear' }]);
      if (!played.ok) throw new Error('The rules do not settle');
      toldBefore = state.facts;
      state = played.state;
      ran = played.ran.map(({ rule }) => rule);
    }
    const speaker = speakerOf(content, ran);
    const { speaking } = await requestFor(content, { state, seen: events.slice(-1), toldBefore }, speaker);
    const ids = (list: typeof speaking.knows) => list.map(({ id }) => id);
    return { speaker, knows: ids(speaking.knows), tells: ids(speaking.tells) };
  };

  test('the scenario decides who answers: her mother, once Meera lets her', async () => {
    const asked = 'spoke_to_mother';
    expect((await answers('greeted')).speaker).toBe('meera');
    // "Meera answers for her mother. She does not trust you enough to let her talk."
    expect((await answers('commanded', asked)).speaker).toBe('meera');
    expect(await answers(asked)).toEqual({
      ...{ speaker: 'mother', knows: ['lives_with_meera'], tells: ['gave_one_already'] },
    });
    // What was told before, she knows. What she tells now stands apart from it.
    expect(await answers(asked, asked)).toEqual({
      ...{ speaker: 'mother', knows: ['gave_one_already', 'lives_with_meera'], tells: ['afraid_in_the_dark'] },
    });
    expect((await answers(asked, asked, asked)).speaker).toBe('mother');
    expect((await answers(asked, 'gave_time')).speaker).toBe('meera');
  });

  test('of several people, the one named first in the trainee’s words answers, and only who is there', () => {
    const rules = content.rules.map((rule) => (rule.id === 'waits' ? { ...rule, answeredBy: 'meera' } : rule));
    expect(speakerOf({ ...content, rules }, ['greets', 'waits', 'mother_shows_it'])).toBe('meera');
    expect(speakerOf({ ...content, rules }, ['greets', 'mother_shows_it', 'waits'])).toBe('mother');
    const nobody = content.rules.map((rule) => ({ ...rule, answeredBy: 'nobody' }));
    expect(speakerOf({ ...content, rules: nobody }, ['greets'])).toBe('meera');
  });

  test('INV-01 what Meera has told of herself, her mother is never given, and the other way round', async () => {
    for (const moment of moments(content)) {
      const [meera, mother] = await Promise.all(
        ['meera', 'mother'].map(async (speaker) => (await requestFor(content, moment, speaker)).speaking),
      );
      const known = (of: typeof meera) => [...(of?.knows ?? []), ...(of?.tells ?? [])].map(({ id }) => id);
      expect(known(mother)).not.toContain('no_sleep_for_nights');
      expect(known(meera)).not.toContain('lives_with_meera');
    }
  });
});

test('a sentence that begins with "In Hindi" reaches only a visit in Hindi, and he is told that he is a man', () => {
  const bath = read('bath');
  const joshi = (language: Language) =>
    whatHeKnows(bath, startState(bath), {
      language,
      speaker: 'joshi',
      seen: [],
      toldBefore: [],
      lines: [],
      closing: false,
    });
  const about = (language: Language) => [/\btum\b/, /\btumhi\b/].map((word) => word.test(joshi(language).persona));
  expect([about('en'), about('hi'), about('hi-Latn'), about('mr')]).toEqual([
    [false, false],
    [true, false],
    [true, false],
    [false, true],
  ]);
  for (const language of LANGUAGES) {
    expect(joshi(language).persona).toMatch(/^A retired schoolteacher[\s\S]*He never uses a word[\s\S]*looks away\.$/);
    expect(joshi(language).self).toBe('man');
  }
});

test('a secret is told on the turn on which it comes out, once, and by whom it belongs to', () => {
  const tablet = read('tablet');
  const before = startState(tablet);
  const [gave, sleep] = ['gave_one_already', 'no_sleep_for_nights'];
  const said = (id: string) => tablet.text.en?.facts?.[id]?.said ?? '';
  const at = (content: ScenarioContent, from: readonly string[], to: readonly string[]) =>
    preparedLine(content, { ...before, facts: [...from] }, { ...before, facts: [...to] }, { language: 'en', n: 0 });
  expect(at(tablet, [gave], [gave, sleep])).toEqual({ text: said(sleep), by: 'meera' });
  expect(at(tablet, [], [gave, sleep]).text).toBe(`${said(gave)} ${said(sleep)}`);
  // Both were told before, so an ordinary line of the moment answers.
  expect(tablet.text.en?.stages?.[before.stage]?.fallback).toContain(at(tablet, [gave, sleep], [gave, sleep]).text);
  const facts = tablet.facts.map((fact) => (fact.id === gave ? { ...fact, character: 'mother' } : fact));
  expect(at({ ...tablet, facts }, [], [gave])).toEqual({ text: said(gave), by: 'mother' });
});
