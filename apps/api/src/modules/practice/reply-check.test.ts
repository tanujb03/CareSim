import { readFileSync } from 'node:fs';
import { ScenarioContent } from '@caresim/contracts';
import { type State, startState } from '@caresim/engine';
import type { Language } from '@caresim/lang';
import { describe, expect, test } from 'vitest';
import { type Line, whatHeKnows } from './patient.ts';
import { faultIn } from './reply-check.ts';

const read = (name: string) => {
  const file = new URL(`../../../../../content/scenarios/${name}.json`, import.meta.url);
  return ScenarioContent.parse(JSON.parse(readFileSync(file, 'utf8')).content);
};
const [bath, tablet, floor] = [read('bath'), read('tablet'), read('floor')];
type Case = {
  content?: ScenarioContent;
  told?: string[];
  heard?: string[];
  language?: Language;
  speaker?: string;
  used?: string[];
  /** What was told before this turn. Without it: everything. */
  toldBefore?: string[];
};
/** What is wrong with a reply, said at the start of a visit. */
function check(
  reply: string,
  { content = bath, told = [], heard = [], language = 'en', speaker, used = [], toldBefore = told }: Case = {},
) {
  const state: State = { ...startState(content), facts: told };
  const lines: Line[] = heard.map((text) => ({ who: 'carer', text }));
  const who = speaker ?? content.characters[0]?.id ?? '';
  const speaking = whatHeKnows(content, state, {
    language,
    speaker: who,
    seen: [],
    toldBefore,
    lines,
    closing: false,
  });
  return faultIn({ reply, used }, { content, state, speaking, trainee: heard });
}

describe('INV-01 a reply gives no secret away', () => {
  test.each<[string, Case]>([
    ['I slipped there once.', {}],
    ['The floor is slippery.', { language: 'hi' }],
    ['वहाँ गिर गया था मैं।', { language: 'hi' }],
    ['main gir gaya tha', { language: 'hi-Latn' }],
    ['पडलो होतो मी.', { language: 'mr' }],
    // The other one's secret is a secret too.
    ['She is afraid of the dark.', { content: tablet }],
    // One is told, and another is not.
    ['I fell, and I miss my wife.', { told: ['fear_of_falling'] }],
  ])('%s', (reply, about) => {
    expect(check(reply, about)).toBe('gives_away');
  });
  test('once it is told, or once the trainee has said that very word, he may say it', () => {
    expect(check('I fell. Right there.', { told: ['fear_of_falling'] })).toBeUndefined();
    expect(check('Fell? Who says so?', { heard: ['Have you fell in there?'] })).toBeUndefined();
    // Another word for it is still his secret.
    expect(check('Slipped? Who says so?', { heard: ['Have you fell in there?'] })).toBe('gives_away');
  });
  test('a fact he says he used has to be one that he was given', () => {
    expect(check('Leave me in peace.', { used: ['was_a_teacher'] })).toBeUndefined();
    expect(check('Leave me in peace.', { used: ['fear_of_falling'] })).toBe('locked_fact');
    // No fact at all, so nothing is given away.
    expect(check('Leave me in peace.', { used: ['this_moment'] })).toBeUndefined();
    const told = { content: tablet, told: ['no_sleep_for_nights'], used: ['no_sleep_for_nights'] };
    expect(check('I am tired.', told)).toBeUndefined();
    expect(check('She is tired.', { ...told, speaker: 'mother' })).toBe('locked_fact');
  });
});

describe('what comes out on this turn is told, whatever the model says that it told', () => {
  const now = { told: ['gave_one_already'], toldBefore: [], content: tablet, used: ['gave_one_already'] };
  test('its words are in the reply, in the language of the visit', () => {
    expect(check('I am a little drowsy.', { ...now, speaker: 'mother' })).toBe('not_told');
    expect(check('Meera gave me one tablet. I had one already.', { ...now, speaker: 'mother' })).toBeUndefined();
    expect(check('थोडे थकले आहे, झोप येते आहे.', { ...now, speaker: 'mother', language: 'mr' })).toBe('not_told');
    expect(check('एक दिली आहे मी.', { ...now, language: 'mr' })).toBeUndefined();
    // Later in the visit, nobody has to tell it again.
    expect(check('I am a little drowsy.', { ...now, toldBefore: now.told, speaker: 'mother' })).toBeUndefined();
  });
  test('of two things, both', () => {
    const two = { told: ['fear_of_falling', 'misses_wife'], toldBefore: [] };
    expect(check('I fell.', two)).toBe('not_told');
    expect(check('I fell. My wife kept the water warm.', two)).toBeUndefined();
  });
});

test('only the letters of the visit’s language', () => {
  expect(check('Leave me, बेटा.')).toBe('wrong_letters');
  expect(check('मुझे छोड़ दो please', { language: 'hi' })).toBe('wrong_letters');
  expect(check('मला त्रास देऊ नका, OK.', { language: 'mr' })).toBe('wrong_letters');
  expect(check('मुझे तंग मत करो।', { language: 'hi-Latn' })).toBe('wrong_letters');
  expect(check('mujhe tang mat karo', { language: 'hi-Latn' })).toBeUndefined();
  // A name, as the services know it. It is turned back before anybody reads it.
  expect(check('NameA, बैठो।', { language: 'hi', heard: ['मैं NameA हूँ।'] })).toBeUndefined();
});

test('at most 45 words, and at least one', () => {
  expect(check(Array(45).fill('no').join(' '))).toBeUndefined();
  expect(check(Array(46).fill('no').join(' '))).toBe('too_long');
  expect(check(Array(46).fill('नहीं').join(' '), { language: 'hi' })).toBe('too_long');
  expect(check(' … ')).toBe('empty');
});

describe('he makes up no medicine, dose, number or name', () => {
  test.each<[string, Case]>([
    ['I take a tablet for that.', {}],
    ['मैंने दवा ले ली।', { language: 'hi' }],
    ['Give me a Crocin.', { content: floor }],
    ['It is only 5 mg.', { content: tablet }],
    ['She needs half a tablet.', { content: tablet }],
    ['Come back in ten minutes.', {}],
    ['मैं ९० साल का हूँ।', { language: 'hi' }],
    ['दहा मिनिटं थांबा.', { language: 'mr' }],
    ['main nau baje nahata hoon', { language: 'hi-Latn' }],
    ['My daughter Sushila does that.', {}],
    ['कल सुनीता आई थी।', { language: 'hi' }],
  ])('%s', (reply, about) => {
    expect(check(reply, about)).toBe('made_up');
  });
  test.each<[string, Case]>([
    ['It’s only one tablet, the sleeping tablet.', { content: tablet }],
    ['एक ही तो गोली है।', { content: tablet, language: 'hi' }],
    ['हाथ दो अपना।', { content: floor, language: 'hi' }],
    ['Haath do apna.', { content: floor, language: 'hi-Latn' }],
    ['I taught in Pune. I’m Mr. Joshi, not a child.', {}],
    ['चार दिन? आज सुबह नहाया मैंने।', { language: 'hi' }],
    ['On Monday, I’ll bathe. God knows.', {}],
    ['Five minutes? Fine, Asha.', { heard: ['I am Asha. Shall we wait five minutes?'] }],
  ])('and this is all in the case: %s', (reply, about) => {
    expect(check(reply, about)).toBeUndefined();
  });
});

test.each([
  ['bath', bath],
  ['tablet', tablet],
  ['floor', floor],
] as const)(
  'every secret of "%s" has a line for when no AI can tell it, and it passes as a reply that does',
  (_, content) => {
    const secrets = content.facts.filter(({ visibility }) => visibility === 'hidden');
    expect(secrets.length).toBeGreaterThan(1);
    for (const { id, character = content.characters[0]?.id ?? '' } of secrets)
      for (const language of ['en', 'hi', 'mr'] as const) {
        const said = content.text[language]?.facts?.[id]?.said ?? '';
        const now = { content, language, told: [id], toldBefore: [], speaker: character };
        expect([id, language, said, check(said, now)]).toEqual([id, language, expect.stringMatching(/\S/), undefined]);
      }
  },
);

test.each([
  ['bath', bath],
  ['tablet', tablet],
  ['floor', floor],
] as const)('the prepared lines of "%s" pass, once everything is told', (_, content) => {
  const told = content.facts.flatMap(({ id, visibility }) => (visibility === 'hidden' ? [id] : []));
  const wrong = (['en', 'hi', 'mr'] as const).flatMap((language) =>
    Object.values(content.text[language]?.stages ?? {})
      .flatMap(({ fallback = [] }) => fallback)
      .flatMap((line) => {
        const fault = check(line, { content, told, language });
        return fault ? [`${fault}: ${line}`] : [];
      }),
  );
  expect(wrong).toEqual([]);
});
