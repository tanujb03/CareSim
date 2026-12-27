import { smooth } from './gestures.ts';

/** What can be heard in his room (design 12.1, Mood). */
export type Sound = 'clock' | 'traffic' | 'radio' | 'birds' | 'fan';

/**
 * How loud each part of the room is at this much trust, from 0 to 1. Wary: the clock and far traffic. Trusting: radio,
 * birds and the fan. It is played by hear.ts.
 */
export function soundAt(warmth: number): Record<Sound, number> {
  const up = smooth(0.2, 0.9, warmth);
  return { clock: 1 - up, traffic: 1 - up, radio: up, birds: up, fan: up };
}
