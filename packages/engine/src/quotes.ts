import type { TurnEvent } from './turn.ts';

// Proof that something was really said (design, section 10.3). It must work in every script. A clean-up that knows
// only English letters turns every Hindi quote into nothing, and nothing is found in any text.

/** Joiners and other signs that nobody sees, such as those that shape joined letters. */
const INVISIBLE = /\p{Default_Ignorable_Code_Point}+/gu;
/** Punctuation and symbols of every script, spaces and line ends. Marks stay: the vowel signs of Hindi are marks. */
const BETWEEN_WORDS = /[\p{P}\p{S}\p{Z}\p{Cc}]+/u;
/** An accent with no letter to stand on. NFKC makes one out of a loose "´", which some type for an apostrophe. */
const LOOSE_MARKS = /^\p{M}+/u;

/** The words of a text, written so that the same words are always equal. */
export function wordsOf(text: string): string[] {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(INVISIBLE, '')
    .normalize('NFKC') // Again: letters that a joiner kept apart may belong together.
    .split(BETWEEN_WORDS)
    .map((word) => word.replace(LOOSE_MARKS, ''))
    .filter((word) => word !== '');
}

/**
 * Where a quote begins in a text, counted in words from 0. Undefined if it is not there, or if nothing is left of it
 * once it is cleaned. Only whole words count.
 */
export function findQuote(text: string, quote: string): number | undefined {
  return findWords(wordsOf(text), wordsOf(quote));
}

/** The same for words that are cleaned already, for whoever looks for many quotes in many texts. */
export function findWords(said: readonly string[], wanted: readonly string[]): number | undefined {
  if (wanted.length === 0) return undefined;
  const at = said.findIndex((_, start) => wanted.every((word, i) => said[start + i] === word));
  return at === -1 ? undefined : at;
}

/** Every way in which one place may be filled: "i (cannot|cant) breathe" is two phrases. */
export function phrases(...patterns: string[]): string[][] {
  const every = (pattern: string): string[] => {
    const choice = /\(([^()]*)\)/.exec(pattern);
    if (!choice) return [pattern];
    const [whole, inside = ''] = choice;
    return inside.split('|').flatMap((one) => every(pattern.replace(whole, one)));
  };
  return patterns.flatMap(every).map(wordsOf);
}

/** An event an AI says it heard, before anybody has checked it. */
export type HeardEvent = {
  readonly event: string;
  readonly quote: string;
  readonly certainty: 'clear' | 'uncertain';
};

/**
 * Turns what an AI heard into events that can be played. An event whose quote is not in the trainee's own words is
 * thrown away (INV-03), also if it was uncertain. This checks the quotes and nothing else: whether an AI may raise the
 * event at all, repeats and the limit of 5 are for the other checks on the Listener's answer (design, section 10.3).
 */
export function keepProven(said: string, heard: readonly HeardEvent[]): TurnEvent[] {
  return heard.flatMap(({ event, quote, certainty }) => {
    const at = findQuote(said, quote);
    return at === undefined ? [] : [{ event, from: 'words' as const, quote, at, certainty }];
  });
}
