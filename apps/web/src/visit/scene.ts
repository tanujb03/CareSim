import type { Attempt, Here } from './visit.ts';

// What one sees and hears of him now. All of it comes from the visit as it is saved. Nothing is made up here.

export type Line = {
  readonly key: string;
  readonly n: number;
  readonly who: string;
  readonly words: string;
  readonly lang: string;
};

/** Who says it. The first person is who the visit is about. */
export const nameOf = ({ scene: { people } }: Attempt, by?: string): string =>
  (people.find(({ id }) => id === by) ?? people[0])?.name ?? '';

const HER: readonly string[] = ['meera', 'mother', 'fernandes'];
/** "Say it to him", "her" or "them" (Screens, Practice). It follows the figure, never the name. */
export function whoOf({ scene: { figures } }: Attempt): 'him' | 'her' | 'them' {
  const [figure, ...others] = figures;
  if (figure === undefined || others.length > 0) return 'them';
  if (figure === 'joshi') return 'him';
  return HER.includes(figure) ? 'her' : 'them';
}

/** The last thing that was said to the trainee: before the first turn, how the door was opened. */
export function lineOf(attempt: Attempt): Line {
  const { turns, opening, language } = attempt;
  const last = turns.findLast(({ reply }) => reply);
  if (!last?.reply) return { key: 'opening', n: 0, who: nameOf(attempt), words: opening.text, lang: language };
  const { text, language: lang, by } = last.reply;
  return { key: last.turnId, n: last.n, who: nameOf(attempt, by), words: text, lang };
}

const comesDown = (body: readonly { event: string }[] | undefined) =>
  body?.some(({ event }) => event === 'came_to_level') === true;
/**
 * The turn with which they last came down to his level, also after the page was loaded again. While it is being sent it
 * counts already: the view sinks at once.
 */
export function cameDownAt({ attempt: { turns, n }, saying }: Here): number {
  if (comesDown(saying?.said.body)) return n + 1;
  return turns.findLast(({ body }) => comesDown(body))?.n ?? 0;
}
