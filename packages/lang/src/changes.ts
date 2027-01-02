import { LANGUAGES, type Language, OWN_NAMES } from './languages.ts';
import { NOT_TRANSLATED } from './load.ts';

/**
 * The words that say what is different between two versions of a scenario. They are not in the packs of the interface:
 * only the server uses them, and a phone would download them for nothing. "{…}" is filled in.
 */
const ENGLISH = {
  // The screen "Deciding on a scenario" has "… is gone" and "Before: …".
  isNew: '{what} is new: {after}',
  isGone: '{what} is gone: {before}',
  isOther: '{what}: {after}. Before: {before}',
  named: '{kind} “{name}”',
  partOf: '{part} of {what}',
  inLanguage: '{what}, {language}',
  startsIn: 'The visit starts in {after}. Before: {before}',
  quoted: '“{text}”',
  nothing: 'nothing',
  yes: 'yes',
  no: 'no',
  and: '{first} and {last}',
  // They stand inside a sentence too. The first letter of a sentence is made a capital where it is told.
  kinds: {
    ...{ characters: 'the person', facts: 'the fact', vars: 'the number', stages: 'the moment', rules: 'a rule' },
    ...{ events: 'what somebody does,', endings: 'the ending', hints: 'the hint', criteria: 'the goal' },
    answers: 'the written answer',
  },
  parts: {
    ...{ title: 'The title', briefing: 'The briefing', contentNote: 'The note on the contents', setting: 'The room' },
    ...{ careRole: 'The role of the carer', topics: 'The topics', difficulty: 'How hard it is' },
    ...{ safetyCritical: 'The mark “about safety”', age: 'The age', languages: 'The languages', voice: 'The voice' },
    ...{ figure: 'The figure', speechStyle: 'The way of speaking', character: 'Who knows it', kind: 'The kind' },
    ...{ visibility: 'Whether it is a secret', guardTerms: 'The words that give it away', start: 'The start' },
    namedBy: 'The words that count as naming it',

    ...{ cue: 'What the body does', nudge: 'What happens when nothing is said', afterMs: 'The wait before that' },
    ...{
      group: 'The group',
      own: 'Whether it is the author’s own',
      better: 'What would be better',
      main: 'The mark “main”',
    },
    ...{ judgedBy: 'Who judges it', shownBy: 'What shows it', feels: 'How it feels', stage: 'The moment' },
    ...{ name: 'The name', persona: 'The character', fact: 'The wording', tell: 'The sign that hints at it' },
    said: 'The sentence that is ready for when it comes out',
    ...{ direction: 'What happens', fallback: 'The prepared lines', meaning: 'The meaning', line: 'The last line' },
    ...{ stages: 'The moments', to: 'What it answers', not: 'What it never follows', ending: 'The ending it is for' },
    ...{ needs: 'The secret that is told before it', lacks: 'The secret that is not told yet' },
    ...{ general: 'When nothing else fits', broad: 'The mark “its words say little”' },
    ...{ say: 'The lines', words: 'The words that call it up', about: 'When it fits' },
    ...{ because: 'The reason given', rubric: 'How it is judged', perception: 'How it feels', hints: 'The wording' },
  },
  rule: {
    when: 'when {event}',
    always: 'at any time',
    if: ', if {conditions}',
    does: ', then {effects}',
    once: ', once only',
    answered: ', and {name} answers',
    priority: ', with priority {n}',
    ...{ stage: 'the moment is {name}', atLeast: '{name} is {n} or more', atMost: '{name} is {n} or less' },
    ...{ has: '{name} is known', lacks: '{name} is not known yet', names: 'it is about {name}' },
    ...{ flagged: 'something counted as {name}', notFlagged: 'nothing counted as {name}' },
    ...{ up: '{name} goes up by {n}', down: '{name} goes down by {n}', ceiling: ', but not above {n}' },
    ...{ floor: ', but not below {n}', set: '{name} becomes {n}', unlock: '{name} becomes known' },
    ...{ goTo: 'the moment becomes {name}', end: 'the visit ends with {name}', flag: 'it counts as {name}' },
  },
  flags: { criticalUnsafe: 'unsafe', repairOffered: 'putting it right' },
} as const;

type Same<T> = { readonly [K in keyof T]: T[K] extends string ? string : Same<T[K]> };
export type ChangeWords = Same<typeof ENGLISH>;

/** The other languages come with S5-03. */
const WORDS: Readonly<Record<Language, ChangeWords | null>> = { en: ENGLISH, hi: null, 'hi-Latn': null, mr: null };

export const hasChangeWords = (language: Language): boolean => WORDS[language] !== null;

/** `mark` goes before a sentence that is English only because the language has none yet. */
export const changeWords = (language: Language): { words: ChangeWords; mark: string } => {
  const words = WORDS[language];
  return words ? { words, mark: '' } : { words: ENGLISH, mark: NOT_TRANSLATED };
};

/** A language by its own name, or by its tag if the interface does not know it. */
export const nameOfLanguage = (tag: string): string => {
  const known = LANGUAGES.find((one) => one === tag);
  return known ? OWN_NAMES[known] : tag;
};

export const fillIn = (words: string, values: Readonly<Record<string, string | number>>): string =>
  words.replace(/\{(\w+)\}/g, (gap, name: string) => String(values[name] ?? gap));
