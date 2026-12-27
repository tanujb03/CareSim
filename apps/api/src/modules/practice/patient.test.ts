import { readFileSync } from 'node:fs';
import { patientMessages } from '@caresim/ai';
import { ScenarioContent } from '@caresim/contracts';
import { findWords, playEvent, playTurn, type State, startState, wordsOf } from '@caresim/engine';
import { describe, expect, test } from 'vitest';
import { speakerOf, whatHeKnows } from './patient.ts';

const read = (name: string) => {
  const file = new URL(`../../../../../content/scenarios/${name}.json`, import.meta.url);
  return ScenarioContent.parse(JSON.parse(readFileSync(file, 'utf8')).content);
};
const SCENARIOS = ['bath', 'tablet', 'floor'].map((name) => ({ name, content: read(name) }));
const VISITS = 150;

/**
 * Every moment of many made-up visits, each different one once: any event may follow any other. The same each time.
 * Two moments are the same if a request could not tell them apart.
 */
function* moments(content: ScenarioContent): Generator<{ state: State; seen: string[] }> {
  let seed = 7;
  const oneOf = <T>(list: readonly T[]): T | undefined => {
    seed = (seed * 48271) % 2147483647;
    return list[seed % list.length];
  };
  const secrets = content.facts.filter((fact) => fact.visibility === 'hidden').map(({ id }) => id);
  const had = new Set<string>();
  const isNew = ({ stage, facts, vars, ending }: State, event = '') => {
    const moment = JSON.stringify([stage, facts.toSorted(), vars.trust, ending !== undefined, event]);
    return !had.has(moment) && had.add(moment);
  };
  for (let visit = 0; visit < VISITS; visit++) {
    let state = startState(content);
    if (isNew(state)) yield { state, seen: [] };
    for (let turn = 0; turn < 30 && state.ending === undefined; turn++) {
      const event = oneOf(content.events)?.id ?? '';
      const fact = event === 'named_hidden_fact' ? oneOf(secrets) : undefined;
      const played = playEvent(content, state, event, fact);
      if (!played.ok) throw new Error('The rules do not settle');
      state = played.state;
      if (isNew(state, event)) yield { state, seen: [event] };
    }
  }
}
const lockedIn = ({ facts }: ScenarioContent, state: State) =>
  facts.filter(({ id, visibility }) => visibility === 'hidden' && !state.facts.includes(id));

async function requestFor(content: ScenarioContent, state: State, seen: readonly string[], speaker: string) {
  const more = { language: 'en' as const, speaker, seen, lines: [], closing: state.ending !== undefined };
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
    for (const { state, seen } of moments(content)) {
      const locked = lockedIn(content, state);
      seenLocked.add(locked.length);
      for (const { id: speaker } of content.characters) {
        const { text } = await requestFor(content, state, seen, speaker);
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
    for (const { state, seen } of moments(marked)) {
      const locked = lockedIn(content, state).map(({ id }) => `[text.en.facts.${id}.fact]`);
      for (const { id: speaker } of content.characters) {
        const { text, speaking } = await requestFor(marked, state, seen, speaker);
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
    for (const event of events) {
      const played = playTurn(content, state, [{ event, from: 'words', quote: 'x', at: 0, certainty: 'clear' }]);
      if (!played.ok) throw new Error('The rules do not settle');
      state = played.state;
      ran = played.ran.map(({ rule }) => rule);
    }
    const speaker = speakerOf(content, ran);
    const { speaking } = await requestFor(content, state, events.slice(-1), speaker);
    return { speaker, knows: speaking.knows.map(({ id }) => id) };
  };

  test('the scenario decides who answers: her mother, once Meera lets her', async () => {
    const asked = 'spoke_to_mother';
    expect((await answers('greeted')).speaker).toBe('meera');
    // "Meera answers for her mother. She does not trust you enough to let her talk."
    expect((await answers('commanded', asked)).speaker).toBe('meera');
    expect(await answers(asked)).toEqual({ speaker: 'mother', knows: ['gave_one_already', 'lives_with_meera'] });
    expect((await answers(asked, asked)).knows).toContain('afraid_in_the_dark');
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
    for (const { state, seen } of moments(content)) {
      const [meera, mother] = await Promise.all(
        ['meera', 'mother'].map(async (speaker) => (await requestFor(content, state, seen, speaker)).speaking),
      );
      const known = (of: typeof meera) => of?.knows.map(({ id }) => id) ?? [];
      expect(known(mother)).not.toContain('no_sleep_for_nights');
      expect(known(meera)).not.toContain('lives_with_meera');
    }
  });
});
