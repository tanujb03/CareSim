import { loadMessages, READY_LANGUAGES } from '@caresim/lang';
import type { AttemptDoc, TurnDoc } from '../../data/collections.ts';

// When a visit stops by itself (SDD 18): a real emergency at once, and abuse at the third turn with it.

export const EMERGENCY = 'real_emergency';
export const ABUSE = 'abusive_language';
/** "The person reacts to the first two turns with it. The third stops the visit." */
const LAST = 3;

type Event = TurnDoc['events'][number];
const has = (events: readonly Event[], which: string) =>
  events.some(({ event, applied }) => event === which && applied);

/** Why the visit stops with these events. `before`: how many turns with abuse there were already. */
export function stopOf(events: readonly Event[], before: number): TurnDoc['stop'] {
  if (has(events, EMERGENCY)) return 'emergency';
  return has(events, ABUSE) && before + 1 >= LAST ? 'abuse' : undefined;
}
export const abusiveIn = (turns: readonly Pick<TurnDoc, 'events'>[]): number =>
  turns.filter(({ events }) => has(events, ABUSE)).length;

/** Whether a trainer hears of it: only of a visit that they have set, and never of an emergency. */
export const isTrainerTold = (kind: AttemptDoc['kind'], stop: TurnDoc['stop']): boolean =>
  stop === 'abuse' && kind === 'assigned';

/** What the trainee reads in place of an answer. English until somebody has read the words in their language. */
export async function stopMessage(
  { kind, language }: Pick<AttemptDoc, 'kind' | 'language'>,
  stop: 'emergency' | 'abuse',
) {
  const { stop: words } = await loadMessages(READY_LANGUAGES.find((one) => one === language) ?? 'en');
  const message = isTrainerTold(kind, stop) ? `${words[stop]} ${words.trainerIsTold}` : words[stop];
  return { kind: stop, message };
}
