import type { Judged } from '@caresim/ai';
import { findQuote, isUnsafeEvent, type Seen, shareWords, wordsOf } from '@caresim/engine';
import type { AiPart } from '../../data/collections.ts';
import { known } from '../practice/ai-minds.ts';
import { isMadeUp } from '../practice/reply-check.ts';
import { linesOf } from '../practice/said.ts';
import { tellsUntold } from '../practice/untold.ts';
import { lineIn } from '../practice/view.ts';
import type { Visit } from './judge.ts';

// What an AI says about a visit is a claim. Here each part of it is held against the words that were really said, and
// against what the rules have found (SDD 10.3). What does not pass is left out, or becomes "not enough evidence".

const MOST_QUOTES = 3;
/** One or two words are no line to learn from. "Take your time." is as good as a line gets. */
const LEAST_LINE = 3;
const MOST_LINE = 30;
const PROMPT_LABEL = /\bName[A-Z]+\b/;

/** Every place where a quote stands in what was said, in words. */
function placesOf(text: string, quote: string): { from: number; to: number }[] {
  const [said, wanted] = [wordsOf(text), wordsOf(quote)];
  return said.flatMap((_, from) =>
    wanted.every((word, i) => said[from + i] === word) ? [{ from, to: from + wanted.length }] : [],
  );
}

type Quote = { readonly turn: number; readonly quote: string };
type About = Visit & {
  /** What was found clearly, without what our own code has raised. */
  readonly seen: readonly Seen[];
};
export type Checked = {
  readonly goals: AiPart['goals'];
  /** Nothing that it gave for them was ever said: worth asking once more. */
  readonly again: readonly string[];
};

export function checkJudged(goals: Judged['goals'], about: About): Checked {
  const { content, turns, seen, neutral } = about;
  const again: string[] = [];
  const textOf = (turn: number) => turns.find(({ n }) => n === turn)?.text ?? '';
  /** What the trainee really said of it, as they said it (INV-03). */
  const realOf = (quotes: readonly Quote[]): Quote[] =>
    quotes
      .map(({ turn, quote }) => ({ turn, quote: neutral.show(quote).trim() }))
      .filter(({ turn, quote }) => findQuote(textOf(turn), quote) !== undefined)
      .filter((one, i, all) => all.findIndex(({ turn, quote }) => turn === one.turn && quote === one.quote) === i);
  /** Also if it shares one word with that: a quote may be cut out anywhere. */
  const isOf = (some: readonly Seen[], { turn, quote }: Quote) => {
    const places = placesOf(textOf(turn), quote);
    return some.some((one) => places.some((place) => shareWords(one, { turn, place })));
  };
  /** At least half of its words: one kind word does not make an order kind, nor the other way round. */
  const isMostly = (some: readonly Seen[], { turn, quote }: Quote) =>
    placesOf(textOf(turn), quote).some(({ from, to }) => {
      const words = Array.from({ length: to - from }, (_, i) => from + i);
      const heard = words.filter((word) =>
        some.some((one) => one.turn === turn && one.place && one.place.from <= word && word < one.place.to),
      );
      return heard.length * 2 >= words.length;
    });
  const quotesOf = (some: readonly Seen[]): Quote[] =>
    some.flatMap(({ turn, quote }) => (quote === undefined ? [] : [{ turn, quote }]));
  const unsafe = seen.filter(({ event }) => isUnsafeEvent(content, event));

  const judged = content.rubric
    .filter(({ judgedBy }) => judgedBy === 'judgement')
    .map(({ criterionId, shownBy }): AiPart['goals'][number] => {
      const unknown = { criterionId, result: 'not_enough_evidence', certainty: 'uncertain', evidence: [] } as const;
      const found = goals.find(({ id }) => id === criterionId);
      if (!found) return unknown;
      const [did, missed] = [realOf(found.did), realOf(found.missed)];
      if (found.did.length + found.missed.length > 0 && did.length + missed.length === 0) {
        again.push(criterionId);
        return unknown;
      }
      // What the rules have heard for this goal and against it. Something else would have shown it: `better`.
      const shows = seen.filter(({ event, better }) => shownBy.includes(event) && better.length === 0);
      const misses = seen.filter(({ better }) => better.some((one) => shownBy.includes(one)));
      const harmful = did.filter((one) => isOf(unsafe, one));
      // Something harmful never shows a goal, however it was announced (INV-13). It speaks against it.
      const good = did.filter((one) => !harmful.includes(one) && !isMostly(misses, one));
      const poor = [
        ...missed.filter((one) => !isMostly(shows, one)),
        ...harmful,
        ...quotesOf(misses.filter((one) => unsafe.includes(one))),
      ];
      // The rules have heard it. Then nobody may say that no such moment came.
      return good.length + poor.length === 0 && shows.length > 0 ? unknown : resultOf(criterionId, good, poor);
    });

  return { goals: judged, again };
}

/** The result is made here, and never by the model (SDD 10.3). */
function resultOf(criterionId: string, did: readonly Quote[], missed: readonly Quote[]): AiPart['goals'][number] {
  // Of each at least one, so that whoever reads "partly" sees both.
  const evidence = [...did.slice(0, 1), ...missed.slice(0, 1), ...did.slice(1), ...missed.slice(1)]
    .filter((one, i, all) => all.findIndex(({ turn, quote }) => turn === one.turn && quote === one.quote) === i)
    .slice(0, MOST_QUOTES)
    .toSorted((a, b) => a.turn - b.turn);
  const result =
    did.length > 0 ? (missed.length > 0 ? 'partly_shown' : 'shown') : missed.length > 0 ? 'not_shown' : 'not_observed';
  return { criterionId, result, certainty: 'clear', evidence };
}

/** Letters of the script that people of this language read. */
function isInScript(text: string, language: string): boolean {
  const isIndic = /\p{Script=Devanagari}/u.test(text);
  return language === 'hi' || language === 'mr' ? isIndic : !isIndic;
}

/** What nobody has said on the visit, and no paper told them, may not come from an AI: a fact, a number, a name. */
function isClean(text: string, { content, attempt, turns }: Visit): boolean {
  const { language, state } = attempt;
  const given = [
    lineIn(content, language, (words) => words.briefing),
    lineIn(content, 'en', (words) => words.briefing),
    ...linesOf(content, language, turns).map((one) => one.text),
  ].join('\n');
  return (
    isInScript(text, language) &&
    !PROMPT_LABEL.test(text) &&
    !tellsUntold(content, state.facts, text) &&
    !isMadeUp(text, given, known(language))
  );
}

/** Before the Listener hears it. */
export function isGoodLine(line: string, visit: Visit): boolean {
  const { length } = wordsOf(line);
  return length >= LEAST_LINE && length <= MOST_LINE && isClean(line, visit);
}
