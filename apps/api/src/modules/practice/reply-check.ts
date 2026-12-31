import type { Said, Speaking } from '@caresim/ai';
import type { ScenarioContent } from '@caresim/contracts';
import { findWords, type State, wordsOf } from '@caresim/engine';
import { NO_NAMES, NOT_TO_INVENT, NUMBERS, waysOf } from './reply-words.ts';

// What a reply must pass before anybody sees it (SDD 10.3). The request holds no secret, so nothing here is the only thing
// between a trainee and a hidden fact (INV-01). It catches what a model guesses, and what it makes up.

const MOST_WORDS = 45;
export type Fault = 'empty' | 'too_long' | 'gives_away' | 'locked_fact' | 'made_up';
type Checked = {
  readonly content: ScenarioContent;
  readonly state: State;
  /** What the request held. This is the case, as far as this person knows it. */
  readonly speaking: Speaking;
  /** Everything that the trainee has said on this visit, not only the last lines. */
  readonly trainee: readonly string[];
};

/** Digits of Hindi and Marathi are the same numbers. */
const digitsIn = (text: string): number[] =>
  (text.replace(/[०-९]/g, (one) => String(one.charCodeAt(0) - 0x966)).match(/\d+/g) ?? []).map(Number);

/** The words of a locked fact, in whatever language: a model may slip into another one. */
function givesAway(said: readonly string[], { content, state, trainee }: Checked): boolean {
  const heard = trainee.map(wordsOf);
  return content.facts.some(
    ({ id, visibility, guardTerms }) =>
      visibility === 'hidden' &&
      !state.facts.includes(id) &&
      Object.values(guardTerms ?? {})
        .flat()
        .map(wordsOf)
        .some(
          (term) => findWords(said, term) !== undefined && !heard.some((line) => findWords(line, term) !== undefined),
        ),
  );
}

/** Everything that a reply may speak of. */
function givenTo({ name, persona, others, knows, tells, shows, direction, lines }: Speaking): string {
  const facts = [...knows, ...tells].map(({ fact }) => fact);
  return [name, persona, ...others, ...facts, ...shows, direction, ...lines.map(({ text }) => text)].join('\n');
}

/** A medicine, a dose, a number or a name that is not in what was given. */
export function isMadeUp(reply: string, given: string, language: Speaking['language']): boolean {
  const said = wordsOf(reply);
  const known = wordsOf(given);
  const isKnown = (word: string) => known.includes(word);

  const everyWay = Object.values(NUMBERS);
  const numbers = new Set([
    ...digitsIn(given),
    ...known.flatMap((word) => everyWay.flatMap((way) => way.get(word) ?? [])),
  ]);
  const counted = said.flatMap((word) => waysOf(language).flatMap((way) => NUMBERS[way].get(word) ?? []));
  if ([...digitsIn(reply), ...counted].some((one) => one !== 1 && !numbers.has(one))) return true;
  if (NOT_TO_INVENT.some((words) => words.some((word) => said.includes(word)) && !words.some(isKnown))) return true;

  // "Then Sushila came." In a sentence, a capital letter is a name. The first word has one anyway.
  const inside = reply.split(/[.!?…:;\n"“”]+/u).flatMap((sentence) =>
    sentence
      .trim()
      .split(/[\s,–—-]+/u)
      .slice(1),
  );
  return inside.some((word) => {
    const [first = ''] = /^\p{Lu}[\p{L}’']*/u.exec(word) ?? [];
    const plain = first.toLowerCase().replaceAll("'", '’');
    const bare = plain.replace(/’s$/, '');
    return first !== '' && !NO_NAMES.has(plain) && !NO_NAMES.has(bare) && !wordsOf(bare).every(isKnown);
  });
}

/** The first thing that is wrong with a reply. Nothing: it may be shown. */
export function faultIn({ reply, used }: Said, checked: Checked): Fault | undefined {
  const said = wordsOf(reply);
  const { knows, tells } = checked.speaking;
  if (said.length === 0) return 'empty';
  if (said.length > MOST_WORDS) return 'too_long';
  if (givesAway(said, checked)) return 'gives_away';
  if (used.some((id) => ![...knows, ...tells].some((fact) => fact.id === id))) return 'locked_fact';
  if (isMadeUp(reply, givenTo(checked.speaking), checked.speaking.language)) return 'made_up';
  return undefined;
}
