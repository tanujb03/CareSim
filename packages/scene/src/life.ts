/**
 * What the room does without you: a breath of wind lifts the curtain, the fan stirs the calendar, birds call, a clock is
 * heard for a while, a street far away. Only sums of the time, so a test can listen for hours.
 */
import { smooth } from './gestures.ts';

/** A number from 0 to 1 that looks like chance, but is always the same for the same n and kind. */
export function chance(n: number, kind: number) {
  const x = Math.sin(n * 127.1 + kind * 311.7 + 4.2) * 43758.5453;
  return x - Math.floor(x);
}

export interface Happening {
  /** When it begins and how long it lasts, in ms. */
  at: number;
  lasts: number;
  /** From 0 to 1. */
  strong: number;
}
interface Kind {
  id: number;
  /** One of them falls somewhere into each stretch of this many ms, or none. */
  stretch: number;
  often: number;
  lasts: readonly [number, number];
}
export const KINDS = {
  wind: { id: 1, stretch: 19_000, often: 0.85, lasts: [6000, 9000] },
  // As long as the longest piece of each in assets/sound. In the mix that Tanuj chose, birds came twice in 40 seconds,
  // clock and street once.
  birds: { id: 2, stretch: 17_000, often: 0.8, lasts: [3500, 3500] },
  clock: { id: 3, stretch: 37_000, often: 0.8, lasts: [7000, 7000] },
  street: { id: 4, stretch: 41_000, often: 0.85, lasts: [7000, 7000] },
} as const satisfies Record<string, Kind>;
export type HappeningKind = keyof typeof KINDS;

/** What falls into stretch number n, if anything. It never reaches into the next one. */
export function happening(kind: HappeningKind, n: number): Happening | undefined {
  const { id, stretch, often, lasts } = KINDS[kind];
  // Nothing at the very start: the first thing you notice should be him.
  if (n < 1 || chance(n, id) > often) return undefined;
  const long = lasts[0] + (lasts[1] - lasts[0]) * chance(n, id + 10);
  return {
    at: n * stretch + (stretch - long) * chance(n, id + 20),
    lasts: long,
    strong: 0.35 + 0.65 * chance(n, id + 30),
  };
}

/** How far the wind lifts the curtain, 0 to 1. Up quickly, down slowly. */
export function curtain(ms: number): number {
  const h = happening('wind', Math.floor(ms / KINDS.wind.stretch));
  if (!h) return 0;
  const u = (ms - h.at) / h.lasts;
  return u <= 0 || u >= 1 ? 0 : h.strong * smooth(0, 0.35, u) * smooth(1, 0.4, u);
}

/** How far the calendar swings from the wall, 0 to 1. The fan does it, and slow waves that never fall together. */
export function calendar(ms: number): number {
  const s = ms / 1000;
  const slow = 0.5 + 0.5 * Math.sin(s * 0.31) * Math.sin(s * 0.173 + 1);
  return slow * (0.5 + 0.25 * Math.sin(s * 1.9) + 0.25 * Math.sin(s * 1.37 + 2));
}
