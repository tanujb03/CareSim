import type { AnswerOf } from '@caresim/contracts';

/** His body and the light of the room, as the API tells them (API 5.1). */
export type Moment = { readonly cue: string; readonly mood: number; readonly description: string };
type Bloom = NonNullable<Extract<AnswerOf<'attempts.get'>, { turns: unknown }>['garland']>[number];
export type Flower = Bloom;

/** A question that has more than one answer. Only that makes him say why. */
export const ASKED = 'asked_open_question';

type Ways = 'good' | 'other' | 'poor';
type Reply = { readonly way: Ways; readonly event: string; readonly isBody?: true };

/**
 * The suggested replies of LandingTalk. What each button says, and what is then said to him, stands in the words of the
 * page under the same name. `event`: what it is in the scenario, for when nobody else listens (INV-03: its words are
 * known, and are the quote).
 */
export const REPLIES = {
  how: { way: 'good', event: 'asked_open_question' },
  sit: { way: 'other', event: 'came_to_level', isBody: true },
  bath: { way: 'poor', event: 'commanded' },
  unhappy: { way: 'good', event: 'acknowledged_feeling' },
  time: { way: 'other', event: 'gave_time' },
  hurry: { way: 'poor', event: 'rushed' },
  why: { way: 'good', event: 'asked_open_question' },
  argue: { way: 'poor', event: 'argued_facts' },
  frightened: { way: 'good', event: 'acknowledged_feeling' },
  together: { way: 'good', event: 'invited_participation' },
  later: { way: 'other', event: 'offered_to_return_later' },
} as const satisfies Record<string, Reply>;
export type ReplyName = keyof typeof REPLIES;

// What fits, the best first. One that was used comes back only when nothing else is left.
const FITS: Record<'closed' | 'wary' | 'nearly' | 'listening' | 'willing', readonly ReplyName[]> = {
  closed: ['unhappy', 'time', 'how', 'sit', 'later', 'hurry', 'argue', 'bath'],
  wary: ['how', 'unhappy', 'sit', 'time', 'later', 'bath', 'hurry', 'argue'],
  nearly: ['why', 'time', 'sit', 'later', 'argue', 'hurry', 'bath'],
  listening: ['frightened', 'time', 'later', 'hurry', 'argue'],
  willing: ['together', 'time', 'later', 'hurry', 'argue'],
};
/** He keeps something to himself, and trusts you enough to be asked: more than half of the five steps. */
const NEARLY = 4;

function fits({ cue, mood }: Moment): readonly ReplyName[] {
  if (cue === 'open_hands') return FITS.willing;
  if (hasTold(cue)) return FITS.listening;
  if (mood >= NEARLY) return FITS.nearly;
  return mood === NEARLY - 1 ? FITS.wary : FITS.closed;
}
/** He only looks at you like this once he has said why. */
export const hasTold = (cue: string): boolean => cue === 'looks_up' || cue === 'open_hands';

/**
 * Three things that could be said now. One of them is a poor choice, on purpose: seeing him close up teaches more than
 * being right (Screens, LandingTalk). It does not always stand in the same place.
 */
export function suggest(now: Moment, used: readonly ReplyName[]): ReplyName[] {
  const all = fits(now);
  const last = used.at(-1);
  const pick = (way: Ways) => {
    const some = all.filter((name) => REPLIES[name].way === way && !(name === 'sit' && used.includes('sit')));
    return some.find((name) => !used.includes(name)) ?? some.find((name) => name !== last) ?? some[0];
  };
  const three = (['good', 'other', 'poor'] as const).flatMap((way) => pick(way) ?? []);
  const turn = used.length % three.length;
  return [...three.slice(turn), ...three.slice(0, turn)];
}
