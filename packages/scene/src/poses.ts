/** Mr. Joshi's 14 poses, and the moments in between when his hands move the towel. The space is explained in stance.ts. */
import { facing, type Numbers, type Stance } from './stance.ts';

export const POSES = [
  'wary',
  'grips_towel',
  'turns_away',
  'looks_to_window',
  'looks_down',
  'glances_at_you',
  'looks_up',
  'listens',
  'thinks',
  'tired',
  'settled',
  'leans_in',
  'smiles',
  'open_hands',
] as const;
export type PoseName = (typeof POSES)[number];

/** Where the towel is: held to his chest, loose on his lap, folded on his lap, or beside him on the bed. */
export type Towel = 'chest' | 'lap' | 'folded' | 'aside';

const about = (axis: 0 | 2, angle: number): Numbers => {
  const q = [0, 0, 0, Math.cos(angle / 2)];
  q[axis] = Math.sin(angle / 2);
  return q;
};

// ---- the towel
/** Lying on his lap, drawn together to the size of the folded one: here the two take each other's place. */
const READY = { looseAt: [0, -0.085, 0.694], looseTurn: about(0, -1.326), looseSize: [1.17, 0.85, 0.506] };
const ON_LAP = { foldedAt: [0, -0.085, 0.694], foldedTurn: about(2, 0) };
const TOWEL: Record<Towel, Pick<Stance, 'looseAt' | 'looseTurn' | 'looseSize' | 'foldedAt' | 'foldedTurn'>> = {
  chest: { looseAt: [0, -0.178, 0.8], looseTurn: about(0, 0), looseSize: [1, 1, 1], ...ON_LAP },
  lap: { looseAt: [0, -0.18, 0.706], looseTurn: about(0, -1.326), looseSize: [1, 0.8, 0.75], ...ON_LAP },
  folded: { ...READY, ...ON_LAP },
  aside: { ...READY, foldedAt: [0.4, 0.0, 0.592], foldedTurn: about(2, 0.3) },
};

// ---- the hands
type Hands = Pick<
  Stance,
  'atR' | 'turnR' | 'poleR' | 'curlR' | 'atL' | 'turnL' | 'poleL' | 'curlL' | 'alongR' | 'alongL'
>;
const FREE = { alongR: [0, 0], alongL: [0, 0] };
const ELBOWS_OUT = { poleR: [-0.34, 0.09, 0.79], poleL: [0.34, 0.08, 0.77] };
const ELBOWS_REST = { poleR: [-0.29, 0.11, 0.8], poleL: [0.29, 0.11, 0.8] };
const ELBOWS_IN = { poleR: [-0.31, 0.17, 0.7], poleL: [0.31, 0.17, 0.7] };

const HOLDING: Hands = {
  atR: [-0.075, -0.203, 0.905],
  turnR: facing([0.95, -0.1, 0.16], [0.1, 1, -0.05]),
  curlR: [0.25],
  atL: [0.085, -0.213, 0.79],
  turnL: facing([-0.95, -0.1, 0.14], [-0.1, 1, -0.05]),
  curlL: [0.25],
  ...ELBOWS_OUT,
  ...FREE,
};
const RESTING: Hands = {
  atR: [-0.105, -0.125, 0.758],
  turnR: facing([0.62, -0.74, -0.1], [0.05, -0.05, -1]),
  curlR: [0],
  atL: [0.108, -0.115, 0.772],
  turnL: facing([-0.7, -0.66, -0.1], [-0.05, -0.05, -1]),
  curlL: [0],
  ...ELBOWS_REST,
  ...FREE,
};
/** On the loose towel in his lap, a little apart. */
const ON_TOWEL: Hands = {
  ...RESTING,
  atR: [-0.12, -0.13, 0.762],
  atL: [0.1, -0.15, 0.778],
  curlR: [0.15],
  curlL: [0.2],
};
const ON_THIGHS: Hands = {
  ...RESTING,
  atR: [-0.15, -0.09, 0.712],
  turnR: facing([0.22, -0.96, -0.1], [0.12, -0.05, -1]),
  atL: [0.152, -0.085, 0.712],
  turnL: facing([-0.22, -0.96, -0.1], [-0.12, -0.05, -1]),
};
/** Palms as far up as a person turns them, and no further. */
const OPEN: Hands = {
  atR: [-0.165, -0.15, 0.8],
  turnR: [0.3998, -0.5596, 0.7251, -0.0367],
  curlR: [-0.45],
  atL: [0.165, -0.15, 0.8],
  turnL: [-0.4005, -0.5601, 0.7241, 0.0383],
  curlL: [-0.45],
  ...ELBOWS_IN,
  ...FREE,
};

// ---- the poses
type Head = Pick<Stance, 'head' | 'look' | 'face'>;
interface Whole extends Stance {
  towel: Towel;
}
const whole = (towel: Towel, body: Numbers, head: Head, hands: Hands, more: Partial<Stance> = {}): Whole => ({
  towel,
  body,
  ...head,
  ...hands,
  ...TOWEL[towel],
  ...more,
});

/** Poses of the head alone. His hands and the towel stay as they are. */
export const HEADS: Partial<Record<PoseName, Head>> = {
  looks_to_window: { head: [-0.95, 0.02, 0], look: [-0.22, 0.02, 0], face: [0.5, 1] },
  looks_down: { head: [-0.12, 0.4, 0], look: [-0.05, 0.32, 0], face: [1.3, 1] },
  listens: { head: [0.2, 0.04, -0.2], look: [0, 0, 1], face: [0.2, 0.35] },
};

const WARY: Head = { head: [-0.55, 0.24, 0], look: [-0.37, 0.3, 0], face: [1, 1] };
const CALM: Head = { head: [-0.06, -0.05, 0.1], look: [0, 0, 1], face: [-0.5, -0.35] };
const TURNED = -0.5;
/** Turned to the side, the towel would hang into his knee. So he holds it a little higher. */
const HIGHER = 0.05;
const WHOLE = {
  wary: whole('chest', [1, 0, 0, 0], WARY, HOLDING),
  grips_towel: whole(
    'chest',
    [1.25, 0.02, 0, 0.9],
    { head: [-0.2, 0.3, 0], look: [-0.08, 0.3, 0], face: [1.1, 1.15] },
    {
      ...HOLDING,
      atR: [-0.062, -0.213, 0.955],
      atL: [0.07, -0.222, 0.87],
      curlR: [0.95],
      curlL: [0.95],
    },
    { looseAt: [0, -0.18, 0.83] },
  ),
  turns_away: whole(
    'chest',
    [1.1, 0, TURNED, 0.3],
    { head: [-1.05, 0.14, 0], look: [-0.3, 0.12, 0], face: [0.8, 1] },
    turnedHands(HOLDING, TURNED * 0.75),
    turnedTowel(TOWEL.chest, TURNED * 0.75),
  ),
  glances_at_you: whole(
    'chest',
    [0.85, 0, 0, 0],
    { head: [-0.34, 0.15, 0], look: [0, 0, 1], face: [0.25, 1] },
    { ...HOLDING, atR: [-0.077, -0.208, 0.885], atL: [0.087, -0.218, 0.77], curlR: [0.15], curlL: [0.15] },
    { looseAt: [0, -0.183, 0.78] },
  ),
  looks_up: whole(
    'lap',
    [0.55, 0, 0, 0],
    { head: [-0.16, 0.17, -0.06], look: [0, 0, 1], face: [-0.15, 0.95] },
    ON_TOWEL,
  ),
  thinks: whole(
    'lap',
    [0.7, 0.03, 0, 0],
    { head: [-0.24, 0.1, 0.06], look: [-0.3, -0.12, 0], face: [0.1, 0.45] },
    {
      ...ON_TOWEL,
      atR: [-0.048, -0.075, 1.165],
      turnR: facing([0.5, 0.25, 0.83], [0.35, 0.9, -0.2]),
      curlR: [1.1],
      poleR: [-0.33, -0.02, 0.8],
      alongR: [0.9, 0],
    },
  ),
  tired: whole(
    'lap',
    [1.35, 0.03, 0, -0.3],
    { head: [0.1, 0.42, 0.12], look: [0, 0.3, 0], face: [2.6, 0.55] },
    { ...ON_TOWEL, atR: [-0.13, -0.15, 0.76], atL: [0.12, -0.16, 0.762], curlR: [0.35], curlL: [0.35] },
  ),
  leans_in: whole(
    'folded',
    [0.2, 0.24, 0, 0],
    { head: [-0.08, 0.02, 0.06], look: [0, 0, 1], face: [-0.2, 0.05] },
    {
      ...RESTING,
      atR: [-0.075, -0.185, 0.775],
      turnR: facing([0.72, -0.66, -0.1], [0.35, 0.3, -0.9]),
      atL: [0.085, -0.195, 0.79],
      turnL: facing([-0.8, -0.58, -0.05], [-0.35, 0.3, -0.9]),
      curlR: [0.3],
      curlL: [0.3],
    },
  ),
  smiles: whole('aside', [0, 0, 0, 0], { head: [-0.02, -0.06, -0.12], look: [0, 0, 1], face: [-0.2, -0.8] }, ON_THIGHS),
  open_hands: whole(
    'aside',
    [0, 0.03, 0, 0],
    { head: [0.03, -0.03, -0.06], look: [0, 0, 1], face: [-0.6, -0.55] },
    OPEN,
  ),
} satisfies Partial<Record<PoseName, Whole>>;
const SETTLED = {
  folded: whole('folded', [0, 0, 0, 0], CALM, RESTING),
  aside: whole('aside', [0, 0, 0, 0], CALM, ON_THIGHS),
};

/** Turns hands and towel with his upper body, about the middle of the seat. */
function turnedPlace([x = 0, y = 0, z = 0]: Numbers, angle: number): Numbers {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [x * c - (y - 0.22) * s, x * s + (y - 0.22) * c + 0.22, z + HIGHER];
}
function turnedTurn([x = 0, y = 0, z = 0, w = 1]: Numbers, angle: number): Numbers {
  const c = Math.cos(angle / 2);
  const s = Math.sin(angle / 2);
  return [c * x - s * y, c * y + s * x, c * z + s * w, c * w - s * z];
}
function turnedHands(h: Hands, angle: number): Hands {
  return {
    ...h,
    atR: turnedPlace(h.atR, angle),
    turnR: turnedTurn(h.turnR, angle),
    atL: turnedPlace(h.atL, angle),
    turnL: turnedTurn(h.turnL, angle),
  };
}
function turnedTowel<T extends (typeof TOWEL)[Towel]>(t: T, angle: number) {
  return { looseAt: turnedPlace(t.looseAt, angle), looseTurn: turnedTurn(t.looseTurn, angle) };
}

// ---- on the way
const LOOKS_AT_HANDS: Head = { head: [0, 0.3, 0.04], look: [0, 0.25, 0], face: [0.9, 0.35] };
/** He draws the loose towel together under his hands. Halfway through this moment it is the folded one. */
const FOLDING = whole('folded', [0.4, 0.04, 0, 0], LOOKS_AT_HANDS, {
  ...RESTING,
  atR: [-0.07, -0.13, 0.775],
  turnR: facing([0.85, -0.5, -0.1], [0.05, -0.1, -1]),
  atL: [0.075, -0.1, 0.785],
  turnL: facing([-0.88, -0.45, -0.1], [-0.05, -0.1, -1]),
  curlR: [0.2],
  curlL: [0.2],
});
const LOOKS_ASIDE: Head = { head: [0.45, 0.3, 0], look: [0.2, 0.25, 0], face: [0.8, 0.15] };
/** His left hand lifts it across, and lays it on the bed. */
const CARRIES = whole(
  'aside',
  [0.1, 0.03, 0.12, 0],
  LOOKS_ASIDE,
  {
    ...RESTING,
    atL: [0.27, -0.13, 0.845],
    turnL: facing([-0.45, -0.88, -0.12], [-0.05, 0, -1]),
    curlL: [0.5],
    poleL: [0.4, 0.2, 0.8],
  },
  { foldedAt: [0.22, -0.1, 0.785], foldedTurn: about(2, 0.15) },
);
const LAYS_DOWN = whole('aside', [0.15, 0.05, 0.2, 0], LOOKS_ASIDE, {
  ...RESTING,
  atL: [0.41, -0.03, 0.652],
  turnL: facing([-0.2, -0.97, -0.12], [-0.05, 0, -1]),
  curlL: [0.2],
  poleL: [0.45, 0.3, 0.8],
});

const LOOSE: readonly Towel[] = ['chest', 'lap'];

export interface OnTheWay {
  stance: Stance;
  /** Where the towel belongs from this moment on. */
  towel: Towel;
}
const only = ({ towel: _, ...stance }: Whole): Stance => stance;
/** What his hands do between two places of the towel. */
export function onTheWay(from: Towel, to: Towel): OnTheWay[] {
  const loose = (t: Towel) => LOOSE.includes(t);
  if (from === to || (loose(from) && loose(to))) return [];
  const folds: OnTheWay[] = [{ stance: only(FOLDING), towel: loose(to) ? to : 'folded' }];
  if (from === 'aside') {
    const back: OnTheWay[] = [
      { stance: only(LAYS_DOWN), towel: 'aside' },
      { stance: only(CARRIES), towel: 'folded' },
    ];
    return loose(to) ? [...back, ...folds] : back;
  }
  if (to !== 'aside') return folds;
  const across: OnTheWay[] = [
    { stance: only(CARRIES), towel: 'folded' },
    { stance: only(LAYS_DOWN), towel: 'aside' },
  ];
  return loose(from) ? [...folds, ...across] : across;
}
export const isFolded = (towel: Towel) => !LOOSE.includes(towel);

/** The pose that fits each of the five steps of trust, when nothing says otherwise. */
export const STEPS: readonly PoseName[] = ['wary', 'glances_at_you', 'looks_up', 'settled', 'open_hands'];
/** How warm the room is at "mood" 1 to 5, which is all that the API tells during a visit (INV-01). */
export const warmthOf = (mood: number) => (Math.min(5, Math.max(1, mood)) - 1) / 4;
export const stepOf = (warmth: number) => Math.round(Math.min(1, Math.max(0, warmth)) * 4);

/** What he sits like now: the pose of his whole body, and perhaps one of his head on top. */
export interface Sits {
  body: PoseName;
  /** A pose of the head alone, on top. */
  head?: PoseName;
  towel: Towel;
  stance: Stance;
}

/** Takes up a pose. What it does not say, such as where the towel is, stays as it was. */
export function takeUp(name: PoseName, before: Sits | undefined, warmth: number): Sits {
  const head = HEADS[name];
  if (head) {
    const base = before ?? takeUp(STEPS[stepOf(warmth)] ?? 'wary', undefined, warmth);
    const own = takeUp(base.body, base, warmth);
    return { ...own, head: name, stance: { ...own.stance, ...head } };
  }
  const found: Whole =
    name === 'settled' ? SETTLED[before?.towel === 'aside' ? 'aside' : 'folded'] : WHOLE[name as keyof typeof WHOLE];
  const { towel, ...stance } = found;
  return { body: name, towel, stance };
}

/** His back and his brows follow his trust as well, whatever the pose. */
export function withTrust(stance: Stance, warmth: number): Stance {
  const [hunch = 0, ...body] = stance.body;
  const [lids = 0, worry = 0] = stance.face;
  return {
    ...stance,
    body: [hunch * 0.6 + (1 - warmth) * 0.4, ...body],
    face: [lids, worry * 0.7 + Math.max(0, 1 - warmth / 0.75) * 0.3],
  };
}

/**
 * You have come down to his level, and he notices: he turns to you, whatever he was doing. How far says how much he
 * looked away before, so somebody wary still keeps a little to himself.
 */
export function noticing(stance: Stance, part: number): Stance {
  if (part <= 0) return stance;
  const [yaw = 0, pitch = 0, roll = 0] = stance.head;
  const [lookYaw = 0, lookPitch = 0, you = 0] = stance.look;
  const [lids = 0, worry = 0] = stance.face;
  return {
    ...stance,
    head: [yaw * (1 - 0.6 * part), pitch * (1 - 0.6 * part), roll + 0.03 * part],
    look: [lookYaw, lookPitch, you + (1 - you) * part],
    face: [lids + (Math.min(lids, 0) - lids) * part, worry - 0.12 * part],
  };
}
