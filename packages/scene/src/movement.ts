/**
 * How Mr. Joshi moves. Only sums here: no 3D and no clock, so the same moment always gives the same pose.
 * Warmth is his trust, from 0 (wary) to 1 (trusting).
 */
import { TIME } from '@caresim/ui';
import { smooth } from './gestures.ts';
import type { PoseName } from './poses.ts';

/** Blinks, breath and the clay's surface change 12 times a second. His large movements do not wait for it. */
export const poseStep = (ms: number) => Math.floor(ms / TIME.frame);

export const between = (a: number, b: number, t: number) => a + (b - a) * t;

/** A number from 0 to 1 that looks like chance, but is always the same for the same n. */
function scattered(n: number) {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
}

const GLANCE = 5200;

/** While he is wary he looks at the window or the floor now and then. */
export function glance(ms: number, warmth: number): { pose: PoseName; part: number } {
  const n = Math.floor(ms / GLANCE);
  const t = (ms % GLANCE) / GLANCE;
  const does = n > 0 && scattered(n) > 0.45;
  const pose: PoseName = scattered(n + 0.5) > 0.5 ? 'looks_to_window' : 'looks_down';
  return { pose, part: does ? smooth(0.1, 0.22, t) * smooth(0.9, 0.76, t) * smooth(0.4, 0.15, warmth) : 0 };
}

/** Is he on his way to or from a glance? Then he needs drawing between the clay's own steps. */
export const glancing = (ms: number, warmth: number) => {
  const { part } = glance(ms, warmth);
  return part > 0 && part < 1;
};

const BLINK = 3700;

/** 1 when his eyes are shut. A blink is two poses long. */
export function blink(ms: number): number {
  const n = Math.floor(ms / BLINK);
  const start = (0.2 + 0.6 * scattered(n + 0.25)) * BLINK;
  const step = poseStep(ms % BLINK) - poseStep(start);
  return step === 0 ? 1 : step === 1 ? 0.55 : 0;
}

/** From -1 to 1, one breath in four seconds. */
export const breath = (ms: number) => Math.sin((ms / 4000) * Math.PI * 2);
