import { smooth } from './gestures.ts';

/** What can be heard in his room. */
export type Sound = 'fan' | 'birds' | 'clock' | 'street';

/**
 * How loud each part of the room is at this much trust, from 0 to 1. Trusting, it is the mix that Tanuj chose by ear:
 * the fan runs softly, and birds, clock and street come and go. Wary, only the clock and the street are left of it, and
 * the fan is half as loud (design 12.1, Mood).
 */
export function soundAt(warmth: number): Record<Sound, number> {
  const up = smooth(0.2, 0.9, warmth);
  return { fan: 0.5 + 0.5 * up, birds: up, clock: 1, street: 1 };
}
