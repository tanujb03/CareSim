import type { ScenarioContent } from '@caresim/contracts';
import { isUnsafeEvent, type Moment } from '@caresim/engine';
import type { FeedbackWords } from '@caresim/lang';
import type { Happened } from '../../data/collections.ts';
import { isOfLibrary, isTellingEvent, tellsUntold } from '../practice/untold.ts';
import { lineIn } from '../practice/view.ts';

// The sentences of the feedback that no AI writes. The author's own come first, then ours. None may tell a fact that the
// trainee never heard (INV-01): not a reason, not the name of an event, and not its ID.

const ANNOUNCED = 'used_force';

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
  /** What the author says about the first rule that ran for it. "You were right there" tells as much as the event's name. */
  const because = ({ event, rules }: Pick<Happened, 'event' | 'rules'>) =>
    isTellingEvent(content, told, event)
      ? undefined
      : first(...rules.map((rule) => lineIn(content, language, (all) => all.because?.[rule])));

  const title = (event: string): string =>
    (isOfLibrary(event) ? of(words.mistakes, event)?.title : named(event, words.own.title)) ?? words.nameless.title;
  const why = (one: Pick<Happened, 'event' | 'rules'>): string =>
    because(one) ??
    of(words.mistakes, one.event)?.why ??
    (isUnsafeEvent(content, one.event) ? words.nameless.unsafe : words.nameless.why);

  const instead = (event: string): string | undefined =>
    isOfLibrary(event) ? of(words.better, event)?.instead : named(event, words.own.instead);

  return {
    title,
    why,
    /** What to do in place of a good step that was missing. */
    instead,
    /** What to do in place of a mistake. `better`: the step that the engine found. */
    insteadOf: (mistake: string, better: string | undefined): string | undefined =>
      of(words.mistakes, mistake)?.instead ?? (better === undefined ? undefined : instead(better)),
    /** Whether a text that is not of the scenario, such as the wording of a goal, names what was never told. */
    tells: (text: string): boolean => tellsUntold(content, told, text),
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
    /** Without the ID of an event of an author's own: that could tell a secret. Its name stands there if it tells none. */
    moment({ turn, did, better, trust, steps }: Moment) {
      const could = isOfLibrary(better) ? of(words.better, better)?.could : named(better, words.own.could);
      return {
        ...{ turn, didText: title(did) },
        ...(isOfLibrary(did) ? { did } : {}),
        ...(isOfLibrary(better) ? { better } : {}),
        ...(could === undefined ? {} : { betterText: could }),
        ...{ trustBefore: trust.before, trustAfter: trust.after, trustCould: trust.could },
        ...(steps.after === undefined ? {} : { stepsAfter: steps.after }),
        ...(steps.could === undefined ? {} : { stepsCould: steps.could }),
      };
    },
  };
}
