/**
 * How Mr. Joshi moves. Only sums here: no 3D and no clock, so the same moment always gives the same pose.
 * Warmth is his trust, from 0 (wary) to 1 (trusting).
 */
import { TIME } from '@caresim/ui';

export type PoseName = 'wary' | 'looks_to_window' | 'looks_down' | 'looks_up' | 'settled' | 'open_hands';

/** Clay holds each pose for one step: 12 a second. */
export const poseStep = (ms: number) => Math.floor(ms / TIME.frame);

export type Steps = 12 | 24 | 'every';
/**
 * The moment his large movements stand at. At 24 every second change falls together with a step of the clay, and at 12
 * all do: with two clocks of their own he would change more often than either says.
 */
export const heldMoment = (ms: number, steps: Steps) => {
  if (steps === 'every') return ms;
  const hold = (TIME.frame * 12) / steps;
  return Math.floor(ms / hold) * hold;
};

const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (from: number, to: number, x: number) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};
export const between = (a: number, b: number, t: number) => a + (b - a) * t;

const STOPS: { at: number; pose: PoseName }[] = [
  { at: 0, pose: 'wary' },
  { at: 0.5, pose: 'looks_up' },
  { at: 0.75, pose: 'settled' },
  { at: 1, pose: 'open_hands' },
];

export interface Mix {
  from: PoseName;
  to: PoseName;
  /** 0 is all "from", 1 is all "to". */
  part: number;
}

/** The two poses nearest to this much trust, and how far he is between them. */
export function poseFor(warmth: number): Mix {
  const w = clamp(warmth);
  let from: PoseName = 'wary';
  let start = 0;
  for (const { at, pose } of STOPS) {
    if (w <= at) return { from, to: pose, part: at === start ? 1 : smooth(start, at, w) };
    from = pose;
    start = at;
  }
  return { from, to: from, part: 1 };
}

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

/** Is he on his way to or from a glance? Then his large movements need drawing between the clay's own steps. */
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
