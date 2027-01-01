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
const MOST_LINE = 30;
/** These results say that something was there to see, so they need a line that shows it (INV-03). */
const NEEDS_QUOTE = ['shown', 'partly_shown', 'not_shown'];
const PROMPT_LABEL = /\bName[A-Z]+\b/;

/** Every place where a quote stands in what was said, in words. */
function placesOf(text: string, quote: string): { from: number; to: number }[] {
  const [said, wanted] = [wordsOf(text), wordsOf(quote)];
  return said.flatMap((_, from) =>
    wanted.every((word, i) => said[from + i] === word) ? [{ from, to: from + wanted.length }] : [],
  );
}

type About = Visit & {
  /** What was found clearly, without what our own code has raised. */
  readonly seen: readonly Seen[];
};
export type Checked = {
  readonly goals: AiPart['goals'];
  /** Judged against what the rules have heard, or "not shown" without the words of the moment: worth asking once more. */
  readonly again: readonly string[];
};

export function checkJudged(goals: Judged['goals'], about: About): Checked {
  const { content, turns, seen, neutral } = about;
  const again: string[] = [];
  const saidIn = (turn: number, quote: string) =>
    findQuote(turns.find(({ n }) => n === turn)?.text ?? '', quote) !== undefined;
  /** Also if it shares a word with something harmful: a quote may be cut out anywhere. */
  const isUnsafe = (turn: number, quote: string) => {
    const places = placesOf(turns.find(({ n }) => n === turn)?.text ?? '', quote);
    return seen.some(
      (one) => isUnsafeEvent(content, one.event) && places.some((place) => shareWords(one, { turn, place })),
    );
  };

  const judged = content.rubric
    .filter(({ judgedBy }) => judgedBy === 'judgement')
    .map(({ criterionId, shownBy }): AiPart['goals'][number] => {
      const unknown = { criterionId, result: 'not_enough_evidence', certainty: 'uncertain', evidence: [] } as const;
      const found = goals.find(({ id }) => id === criterionId);
      if (!found) return unknown;
      const refuse = () => {
        again.push(criterionId);
        return unknown;
      };
      const { result } = found;
      if (!NEEDS_QUOTE.includes(result)) {
        // The rules have heard it. Whoever says that no such moment came has not looked.
        const wasThere = seen.some(({ event, better }) => shownBy.includes(event) && better.length === 0);
        return result === 'not_observed' && wasThere
          ? refuse()
          : { ...unknown, result, certainty: result === 'not_observed' ? 'clear' : 'uncertain' };
      }
      const real = found.evidence
        .map(({ turn, quote }) => ({ turn, quote: neutral.show(quote).trim() }))
        .filter(({ turn, quote }) => saidIn(turn, quote))
        .filter((one, i, all) => all.findIndex(({ turn, quote }) => turn === one.turn && quote === one.quote) === i)
        .toSorted((a, b) => a.turn - b.turn);
      // Something harmful never shows a goal, however it was announced (INV-13).
      const evidence = (result === 'not_shown' ? real : real.filter(({ turn, quote }) => !isUnsafe(turn, quote))).slice(
        0,
        MOST_QUOTES,
      );
      // An invented quote for something good is thrown away, and asking again would only bring another (INV-03). But that
      // something was missed, and nobody says where, is worth a second look.
      if (evidence.length === 0) return real.length > 0 || result === 'not_shown' ? refuse() : unknown;
      const speaksFor = seen.some(({ event, better }) => shownBy.includes(event) && better.length === 0);
      const speaksAgainst = seen.some(
        ({ event, better }) => !isUnsafeEvent(content, event) && better.some((one) => shownBy.includes(one)),
      );
      if ((result === 'not_shown' && speaksFor) || (result === 'shown' && speaksAgainst)) return refuse();
      return { criterionId, result, certainty: 'clear', evidence };
    });

  return { goals: judged, again };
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
  return length > 0 && length <= MOST_LINE && isClean(line, visit);
}
