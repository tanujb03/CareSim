/** Mr. Joshi's 10 gestures. Each starts from the pose he is in, plays once, and ends there again. */
import { isFolded, type Towel } from './poses.ts';
import { facing, type Numbers, type Stance } from './stance.ts';

const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (from: number, to: number, x: number) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** Up, stay, and down again. */
const there = (u: number, up = 0.3, down = 0.7) => smooth(0, up, u) * smooth(1, down, u);
const add = (a: Numbers, b: Numbers): Numbers => a.map((v, i) => v + (b[i] ?? 0));
const lerp = (a: Numbers, b: Numbers, t: number): Numbers => a.map((v, i) => v + ((b[i] ?? 0) - v) * t);
function turned(a: Numbers, b: Numbers, t: number): Numbers {
  const same = a.reduce((n, v, i) => n + v * (b[i] ?? 0), 0) < 0 ? -1 : 1;
  const q = lerp(
    a,
    b.map((v) => v * same),
    t,
  );
  const length = Math.hypot(...q);
  return q.map((v) => v / length);
}

interface Reach {
  at: Numbers;
  fingers: Numbers;
  palm: Numbers;
  pole: Numbers;
  curl?: number;
  along?: Numbers;
  /** How the hand is turned halfway, if the shortest way would twist his arm further than a body can. */
  through?: Numbers;
}
/** Takes one hand to a place, by this much. It swings a little away from his body on the way. */
function reach(s: Stance, k: 'R' | 'L', to: Reach, part: number, swing = 0.05): Stance {
  const end = facing(to.fingers, to.palm);
  const start = s[`turn${k}`];
  const turn = to.through
    ? turned(turned(start, to.through, part), turned(to.through, end, part), part)
    : turned(start, end, part);
  const away = Math.sin(Math.PI * part) * swing;
  return {
    ...s,
    [`at${k}`]: add(lerp(s[`at${k}`], to.at, part), [0, -away, 0]),
    [`turn${k}`]: turn,
    [`pole${k}`]: lerp(s[`pole${k}`], to.pole, part),
    [`curl${k}`]: lerp(s[`curl${k}`], [to.curl ?? 0], part),
    [`along${k}`]: lerp(s[`along${k}`], to.along ?? [0, 0], part),
  };
}
const head = (s: Stance, by: Numbers): Stance => ({ ...s, head: add(s.head, by) });
const body = (s: Stance, by: Numbers): Stance => ({ ...s, body: add(s.body, by) });
/** Turned away from you, his right arm is too far back to reach forward. So he turns halfway to you with it. */
const unturn = (s: Stance, part: number) => body(s, [0, 0, -(s.body[2] ?? 0) * 0.6 * part, 0]);
const look = (s: Stance, to: Numbers, part: number): Stance => ({ ...s, look: lerp(s.look, to, part) });
const face = (s: Stance, by: Numbers): Stance => ({ ...s, face: add(s.face, by) });
const wave = (u: number, times: number) => Math.sin(u * Math.PI * 2 * times);

interface Gesture {
  ms: number;
  /** u runs from 0 to 1. */
  play: (u: number, base: Stance, towel: Towel) => Stance;
}

const nod = (u: number, s: Stance) => head(s, [0, 0.13 * there(u, 0.2, 0.75) * (1 - wave(u + 0.125, 2)), 0]);

export const GESTURES = {
  nods: { ms: 1500, play: (u, s) => nod(u, s) },
  shakes_head: {
    ms: 1700,
    play: (u, s) => face(head(s, [0.24 * wave(u, 2) * there(u), 0.05 * there(u), 0]), [0.3 * there(u), 0.2 * there(u)]),
  },
  sighs: {
    ms: 3000,
    play: (u, s) => {
      const up = smooth(0, 0.3, u) * smooth(0.55, 0.35, u);
      const down = smooth(0.35, 0.6, u) * smooth(1, 0.8, u);
      return face(
        head(body(s, [0.35 * down - 0.4 * up, 0, 0, 0.9 * up - 0.4 * down]), [0, 0.12 * down - 0.07 * up, 0]),
        [0.8 * down, 0],
      );
    },
  },
  shrugs: {
    ms: 1900,
    play: (u, s, towel) => {
      const part = there(u);
      const lifted = head(body(s, [0, 0, 0, 1.5 * part]), [0, 0, 0.12 * part]);
      if (!isFolded(towel)) return lifted;
      const palm = (x: number): Reach => ({
        at: [x * 0.2, -0.13, 0.81],
        fingers: [x * 0.35, -0.9, 0.2],
        palm: [-x * 0.75, -0.1, 0.65],
        pole: [x * 0.33, 0.19, 0.72],
        curl: -0.2,
      });
      return reach(reach(lifted, 'R', palm(-1), part), 'L', palm(1), part);
    },
  },
  waves_off: {
    ms: 2200,
    play: (u, s) => {
      const part = there(u);
      const side = 0.055 * wave(u, 2) * part;
      const hand: Reach = {
        at: [-0.17 + side, -0.27, 1.02],
        fingers: [0.35 + side * 6, -0.3, 0.9],
        palm: [0.2, -0.95, -0.2],
        pole: [-0.38, 0.0, 0.72],
        curl: -0.25,
        through: facing([0.3, -0.75, 0.5], [0.9, 0.3, -0.1]),
      };
      return head(reach(s, 'R', hand, part), [0.12 * wave(u, 2) * part, 0, 0]);
    },
  },
  points_to_floor: {
    ms: 2400,
    play: (u, s) => {
      const part = there(u);
      const hand: Reach = {
        at: [-0.21, -0.26, 0.87],
        fingers: [-0.05, -0.8, -0.6],
        palm: [0.6, 0.45, -0.65],
        pole: [-0.38, 0.12, 0.75],
        curl: -0.3,
      };
      return look(head(reach(unturn(s, part), 'R', hand, part), [-0.12 * part, 0.2 * part, 0]), [-0.15, 0.32, 0], part);
    },
  },
  hand_to_heart: {
    ms: 2800,
    play: (u, s, towel) => {
      const part = there(u);
      const hand: Reach = {
        at: [-0.055, towel === 'chest' ? -0.2 : -0.02, 0.945],
        fingers: [0.92, 0.0, 0.38],
        palm: [0.05, 1, 0],
        pole: [-0.36, 0.06, 0.78],
        curl: 0.1,
        along: [0, 1],
      };
      return face(head(reach(s, 'R', hand, part), [0, 0.12 * part, 0.04 * part]), [0.7 * part, 0]);
    },
  },
  wipes_eyes: {
    ms: 3000,
    play: (u, s) => {
      const part = there(u);
      const hand: Reach = {
        at: [-0.075 + 0.008 * wave(u, 3), -0.035, 1.235],
        fingers: [0.32, 0.22, 0.92],
        palm: [0.35, 0.9, -0.2],
        pole: [-0.36, -0.06, 0.86],
        curl: 0.5,
        along: [1, 0],
      };
      return face(head(reach(s, 'R', hand, part, 0.08), [0.05 * part, 0.24 * part, 0]), [3.5 * part, 0.2 * part]);
    },
  },
  rubs_knee: {
    ms: 3200,
    play: (u, s) => {
      const part = there(u);
      const hand: Reach = {
        at: [-0.17, -0.2 + 0.035 * wave(u, 3), 0.69],
        fingers: [0.1, -0.97, -0.2],
        palm: [0.1, -0.18, -1],
        pole: [-0.36, 0.14, 0.78],
        curl: 0.35,
      };
      const bowed = head(body(unturn(s, part), [0, 0.1 * part, 0, 0]), [-0.08 * part, 0.24 * part, 0]);
      return face(look(reach(bowed, 'R', hand, part), [-0.12, 0.3, 0], part), [0.5 * part, 0.35 * part]);
    },
  },
  greets: {
    ms: 2600,
    // While he holds the towel to his chest, his hands are not free for a namaste. Then he nods.
    play: (u, s, towel) => {
      if (towel === 'chest') return nod(u, s);
      const part = there(u);
      const palm = (x: number): Reach => ({
        at: [x * 0.022, -0.13, 0.96],
        fingers: [-x * 0.05, -0.22, 0.97],
        palm: [-x, 0, 0],
        pole: [x * 0.4, 0.06, 0.82],
        curl: -0.35,
        along: [0, 1],
      });
      return head(reach(reach(s, 'R', palm(-1), part), 'L', palm(1), part), [0, 0.18 * part, 0]);
    },
  },
} satisfies Record<string, Gesture>;
export type GestureName = keyof typeof GESTURES;
