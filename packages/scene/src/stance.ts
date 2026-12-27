/**
 * How Mr. Joshi sits, in numbers. A stance can be mixed with others, so every way between two poses is only a sum.
 * Lengths are in metres and angles in radians, in the space of the scripts in art/: x to his left, y to his back, z up.
 * R is his right side, at x < 0. The window is on that side.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';

export type Numbers = readonly number[];
export type Side = 'R' | 'L';

export interface Stance {
  /** Hunched (1 is the wary back), leaning towards you, turned to his left, shoulders up. */
  body: Numbers;
  /** Turned to his left, bowed, tilted. */
  head: Numbers;
  /** Eyes to his left, eyes down, and how much they look at you instead (0 to 1). */
  look: Numbers;
  /** Eyelids down, and worry in brows and mouth. */
  face: Numbers;
  /** Where each wrist is, how the hand is turned, where the elbow points, how far the fingers are curled. */
  atR: Numbers;
  turnR: Numbers;
  poleR: Numbers;
  curlR: Numbers;
  atL: Numbers;
  turnL: Numbers;
  poleL: Numbers;
  curlL: Numbers;
  /** How much each hand moves along with his head, and with his chest. */
  alongR: Numbers;
  alongL: Numbers;
  /** The towel as one loose cloth, and the towel folded. Only one of them is drawn; the other waits in the same place. */
  looseAt: Numbers;
  looseTurn: Numbers;
  looseSize: Numbers;
  foldedAt: Numbers;
  foldedTurn: Numbers;
}
export type Channel = keyof Stance;
const TURNS: ReadonlySet<Channel> = new Set(['turnR', 'turnL', 'looseTurn', 'foldedTurn']);

/** Adds stances up, each with its weight. The weights add up to 1. */
export function mix(parts: readonly { stance: Stance; weight: number }[]): Stance {
  const first = parts[0]?.stance;
  if (!first) throw new Error('Nothing to mix');
  const out = {} as Record<Channel, Numbers>;
  for (const channel of Object.keys(first) as Channel[]) {
    const sum = first[channel].map(() => 0);
    let before = first[channel];
    for (const { stance, weight } of parts) {
      const values = stance[channel];
      // A turn and its negative are the same turn. Always the one nearer to the one before.
      const same = TURNS.has(channel) && values.reduce((n, v, i) => n + v * (before[i] ?? 0), 0) < 0 ? -1 : 1;
      before = values.map((v) => v * same);
      before.forEach((v, i) => {
        sum[i] = (sum[i] ?? 0) + v * weight;
      });
    }
    const length = TURNS.has(channel) ? Math.hypot(...sum) : 1;
    out[channel] = sum.map((v) => v / length);
  }
  return out;
}
export const mixTwo = (a: Stance, b: Stance, part: number) =>
  mix([
    { stance: a, weight: 1 - part },
    { stance: b, weight: part },
  ]);

/** A hand's turn, from where its fingers point and where its palm faces. */
export function facing(fingers: Numbers, palm: Numbers): Numbers {
  const z = new Vector3().fromArray(fingers).normalize();
  const p = new Vector3().fromArray(palm);
  const y = p.addScaledVector(z, -p.dot(z)).normalize().negate();
  const x = new Vector3().crossVectors(y, z);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)).toArray();
}
