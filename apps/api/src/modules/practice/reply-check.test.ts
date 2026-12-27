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
};
/** What is wrong with a reply, said at the start of a visit. */
function check(
  reply: string,
  { content = bath, told = [], heard = [], language = 'en', speaker, used = [] }: Case = {},
) {
  const state: State = { ...startState(content), facts: told };
  const lines: Line[] = heard.map((text) => ({ who: 'carer', text }));
  const who = speaker ?? content.characters[0]?.id ?? '';
  const speaking = whatHeKnows(content, state, {
    language,
    speaker: who,
    seen: [],
    toldBefore: [],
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
    expect(check('Leave me in peace.', { used: ['nothing_like_this'] })).toBe('locked_fact');
    const told = { content: tablet, told: ['no_sleep_for_nights'], used: ['no_sleep_for_nights'] };
    expect(check('I am tired.', told)).toBeUndefined();
    expect(check('She is tired.', { ...told, speaker: 'mother' })).toBe('locked_fact');
  });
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
