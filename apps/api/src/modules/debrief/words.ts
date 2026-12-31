import type { ScenarioContent } from '@caresim/contracts';
import { findWords, isUnsafeEvent, LIBRARY, type Moment, wordsOf } from '@caresim/engine';
import type { FeedbackWords } from '@caresim/lang';
import type { Happened } from '../../data/collections.ts';
import { lineIn } from '../practice/view.ts';

// The sentences of the feedback that no AI writes. The author's own come first, then ours. None may tell a fact that the
// trainee never heard (INV-01): not a reason, not the name of an event, and not its ID.

const ANNOUNCED = 'used_force';
const libraryEvents: ReadonlySet<string> = new Set(Object.values(LIBRARY).flat());
/** Its ID says no more than our own words do. An author's own could be "said_that_he_fell". */
export const isOfLibrary = (event: string): boolean => libraryEvents.has(event);

/**
 * Whether a text has words of a fact that was never told, in whatever language. Stricter than the check of a reply:
 * that the trainee used the word first is no excuse here, because "He fell" would then tell them that they were right.
 */
export function tellsUntold({ facts }: Pick<ScenarioContent, 'facts'>, told: readonly string[], text: string): boolean {
  // "said_that_he_fell" is one word for the computer, and five for whoever reads it.
  const said = wordsOf(text.replaceAll('_', ' '));
  return facts.some(
    ({ id, visibility, guardTerms = {}, namedBy = {} }) =>
      visibility === 'hidden' &&
      !told.includes(id) &&
      [...Object.values(guardTerms), ...Object.values(namedBy)]
        .flat()
        .some((term) => findWords(said, wordsOf(term)) !== undefined),
  );
}

type About = {
  readonly content: ScenarioContent;
  /** The hidden facts that were told by the end of the visit. */
  readonly told: readonly string[];
  readonly language: string;
  readonly words: FeedbackWords;
};

export function createSentences({ content, told, language, words }: About) {
  const isSafe = (text: string | undefined): text is string =>
    text !== undefined && text !== '' && !tellsUntold(content, told, text);
  const first = (...texts: readonly (string | undefined)[]): string | undefined => texts.find(isSafe);
  const nameOf = (event: string) => lineIn(content, language, (all) => all.events?.[event]?.name);
  /** The author's name for an event of their own, in one of our sentences. Nothing if there is none, or it tells too much. */
  const named = (event: string, sentence: string): string | undefined => {
    const name = nameOf(event);
    return isSafe(name) ? sentence.replace('{name}', () => name) : undefined;
  };
  const of = <T>(all: Readonly<Record<string, T>>, event: string): T | undefined =>
    Object.hasOwn(all, event) ? all[event] : undefined;
  /** What the author says about the first rule that ran for it. */
  const because = ({ rules }: Pick<Happened, 'rules'>) =>
    first(...rules.map((rule) => lineIn(content, language, (all) => all.because?.[rule])));

  const title = (event: string): string =>
    (isOfLibrary(event) ? of(words.mistakes, event)?.title : named(event, words.own.title)) ?? words.nameless.title;
  const why = (one: Pick<Happened, 'event' | 'rules'>): string =>
    because(one) ?? of(words.mistakes, one.event)?.why ?? words.nameless.why;

  const instead = (event: string): string | undefined =>
    isOfLibrary(event) ? of(words.better, event)?.instead : named(event, words.own.instead);

  return {
    title,
    why,
    /** What to do in its place. */
    instead,
    /** The heading where something good was missing. */
    missed(event: string): string {
      const text = instead(event);
      return text === undefined ? words.nameless.title : words.missed.replace('{instead}', () => text);
    },
    /** Nothing if there is no sentence that tells no secret. Then it is left out. */
    wentWell: (one: Happened): string | undefined =>
      because(one) ?? (isOfLibrary(one.event) ? of(words.good, one.event) : named(one.event, words.own.good)),
    safety(one: Happened): string {
      const isOwn = !isOfLibrary(one.event) && isUnsafeEvent(content, one.event);
      // Only what is done with the hands can be announced before it is done.
      return one.event === ANNOUNCED || isOwn ? `${why(one)} ${words.announced}` : why(one);
    },
    /** Nothing for an event of an author's own: the answer has to name its ID, and that could tell a secret. */
    moment({ turn, did, better, trust, steps }: Moment) {
      if (!isOfLibrary(did) || !isOfLibrary(better)) return undefined;
      const could = of(words.better, better)?.could;
      return {
        ...{ turn, did, better, didText: title(did) },
        ...(could === undefined ? {} : { betterText: could }),
        ...{ trustBefore: trust.before, trustAfter: trust.after, trustCould: trust.could },
        ...(steps.after === undefined ? {} : { stepsAfter: steps.after }),
        ...(steps.could === undefined ? {} : { stepsCould: steps.could }),
      };
    },
  };
}
