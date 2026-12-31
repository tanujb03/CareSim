import type { ScenarioContent } from '@caresim/contracts';
import { findWords, LIBRARY, wordsOf } from '@caresim/engine';

// What would tell a trainee, after a visit, a fact that they never heard (INV-01).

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

/** Whether an author's own event gives a fact away by its ID, or by its name in any language. */
export const isTellingEvent = (content: ScenarioContent, told: readonly string[], event: string): boolean =>
  !isOfLibrary(event) &&
  [event, ...Object.values(content.text).map(({ events }) => events?.[event]?.name ?? '')].some((text) =>
    tellsUntold(content, told, text),
  );
