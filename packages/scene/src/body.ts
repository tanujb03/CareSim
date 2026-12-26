/**
 * From a stance to his bones. The arms are worked out from where the hands are, at every picture, so a hand stays on the
 * towel while he breathes, leans or straightens up. The same sums as pose() in art/light.py.
 */
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { Numbers, Side, Stance } from './stance.ts';

export type Bones = Map<string, Matrix4>;
export const SIDES: readonly Side[] = ['R', 'L'];
const SIGN = { R: -1, L: 1 };
/** Size of his head, and how it stands in the file. */
const HEAD = 0.128;
const HEAD_AT = new Vector3(0, 0.135, 1.315);
const HEAD_TURN = { yaw: -0.06, pitch: -0.05, roll: 0.1 };
/** Where home.py seats him in the room. The browser and the light pictures use the same place. */
export const SEAT = new Matrix4().makeTranslation(0.02, 0.13, -0.022).multiply(new Matrix4().makeRotationZ(-0.16));

const turning = (pitch: number, roll: number, yaw: number) =>
  new Matrix4().makeRotationFromEuler(new Euler(pitch, roll, yaw, 'ZXY'));
const place = (m: Matrix4) => new Vector3().setFromMatrixPosition(m);
const turnOf = (m: Matrix4) => new Matrix4().extractRotation(m);
const about = (p: Vector3, turn: Matrix4) =>
  new Matrix4().makeTranslation(p).multiply(turn).multiply(new Matrix4().makeTranslation(p.clone().negate()));
const at = (p: Vector3, turn: Matrix4) => new Matrix4().makeTranslation(p).multiply(turn);
const between = (a: Vector3, b: Vector3) =>
  new Matrix4().makeRotationFromQuaternion(
    new Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize()),
  );
const vector = (n: Numbers) => new Vector3().fromArray(n);
const limit = (x: number, most: number) => Math.min(most, Math.max(-most, x));
export const bone = (bones: Bones, name: string) => {
  const m = bones.get(name);
  if (!m) throw new Error(`He has no bone called ${name}`);
  return m;
};

/** A bone's frame: z along it, x out of the plane the arm bends in. */
function along(way: Vector3, side: Vector3) {
  const z = way.clone().normalize();
  const x = side.clone().addScaledVector(z, -side.dot(z)).normalize();
  return new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z);
}

/** Two bones that reach the wrist. The elbow points towards the pole. */
function arm(shoulder: Vector3, wrist: Vector3, pole: Vector3, upper: number, fore: number) {
  const far = Math.min(shoulder.distanceTo(wrist), (upper + fore) * 0.999);
  const way = wrist.clone().sub(shoulder).normalize();
  const x = (upper * upper - fore * fore + far * far) / (2 * far);
  const y = Math.sqrt(Math.max(0, upper * upper - x * x));
  const out = pole.clone().sub(shoulder);
  out.addScaledVector(way, -out.dot(way)).normalize();
  const elbow = shoulder.clone().addScaledVector(way, x).addScaledVector(out, y);
  const side = new Vector3().crossVectors(elbow.clone().sub(shoulder), wrist.clone().sub(elbow));
  return { upper: along(elbow.clone().sub(shoulder), side), fore: along(wrist.clone().sub(elbow), side), elbow };
}

/** Where every bone goes. "eye" is where you look from, so that he can look at you. */
export function solve(rest: Bones, s: Stance, eye: Vector3): Bones {
  const out: Bones = new Map(rest);
  const r = (name: string) => bone(rest, name);
  const p = (name: string) => place(r(name));
  const put = (name: string, m: Matrix4) => out.set(name, m);
  const [hunch = 0, lean = 0, sway = 0, shrug = 0] = s.body;
  const spine = about(p('spine'), turning(0.052 * hunch + 0.6 * lean, 0, 0.4 * sway));
  const chest = spine.clone().multiply(about(p('chest'), turning(0.07 * hunch + 0.4 * lean, 0, 0.6 * sway)));
  put('spine', spine.clone().multiply(r('spine')));
  put('chest', chest.clone().multiply(r('chest')));

  const [yaw = 0, pitch = 0, roll = 0] = s.head;
  const restTurn = turning(HEAD_TURN.pitch, HEAD_TURN.roll, HEAD_TURN.yaw);
  const headTurn = turning(pitch, roll, yaw).multiply(restTurn.clone().invert());
  // Sitting up at ease, the head of an old man settles a little into his shoulders, and forward.
  const ease = 1 - Math.min(1, Math.max(0, hunch));
  const headAt = p('head')
    .applyMatrix4(chest)
    .add(new Vector3(0, -0.012 * ease, -0.026 * ease));
  const head = at(headAt, headTurn).multiply(new Matrix4().makeTranslation(p('head').negate()));
  put('head', head.clone().multiply(r('head')));
  const neckAt = p('neck').applyMatrix4(chest);
  const neckTurn = between(p('head').sub(p('neck')), headAt.clone().sub(neckAt));
  neckTurn.multiply(new Matrix4().makeRotationZ((yaw - HEAD_TURN.yaw) * 0.4 + sway * 0.6)).multiply(turnOf(r('neck')));
  put('neck', at(neckAt, neckTurn));

  // How far his eyes turn to meet yours.
  const middle = at(HEAD_AT, restTurn);
  const seen = eye.clone().applyMatrix4(SEAT.clone().multiply(head).multiply(middle).invert());
  seen
    .divideScalar(HEAD)
    .sub(new Vector3(0, -0.665, 0))
    .normalize();
  const [lookYaw = 0, lookPitch = 0, you = 0] = s.look;
  const eyeYaw = lookYaw * (1 - you) + limit(Math.atan2(seen.x, -seen.y), 0.5) * you;
  const eyePitch = lookPitch * (1 - you) + limit(Math.asin(-seen.z) - Math.atan2(0.012, 0.14), 0.35) * you;
  const [lids = 0] = s.face;

  for (const k of SIDES) {
    const clav = chest.clone().multiply(about(p(`clav${k}`), turning(0, SIGN[k] * 0.035 * hunch, 0)));
    clav.premultiply(new Matrix4().makeTranslation(0, 0, 0.022 * shrug + 0.012 * ease));
    put(`clav${k}`, clav.clone().multiply(r(`clav${k}`)));

    const wanted = new Matrix4().compose(
      vector(s[`at${k}`]),
      new Quaternion().fromArray([...s[`turn${k}`]]),
      new Vector3(1, 1, 1),
    );
    const [withHead = 0, withChest = 0] = s[`along${k}`];
    const hand = follow(follow(wanted, head, withHead), chest, withChest);
    const wrist = place(hand);
    const upper = p(`upper${k}`).distanceTo(p(`fore${k}`));
    const fore = p(`fore${k}`).distanceTo(p(`hand${k}`));
    const shoulder = p(`upper${k}`).applyMatrix4(clav);
    const bent = arm(shoulder, wrist, vector(s[`pole${k}`]), upper, fore);
    put(`upper${k}`, at(shoulder, bent.upper));
    put(`fore${k}`, at(bent.elbow, bent.fore));
    put(`hand${k}`, hand);

    // The end of the sleeve turns with the hand and points along the arm.
    const cuff = turnOf(hand)
      .multiply(turnOf(r(`hand${k}`)).invert())
      .multiply(turnOf(r(`wrist${k}`)));
    const z = (m: Matrix4) => new Vector3().setFromMatrixColumn(m, 2);
    put(`wrist${k}`, at(wrist, between(z(cuff), z(bent.fore)).multiply(cuff)));
    const [curl = 0] = s[`curl${k}`];
    const moved = hand.clone().multiply(r(`hand${k}`).clone().invert());
    const finger = moved.multiply(r(`finger${k}`)).multiply(new Matrix4().makeRotationX(curl * 0.45));
    put(`finger${k}`, finger);
    const tip = finger
      .clone()
      .multiply(r(`finger${k}`).clone().invert())
      .multiply(r(`tip${k}`));
    put(`tip${k}`, tip.multiply(new Matrix4().makeRotationX(curl * 0.8)));

    const aim = new Matrix4().makeRotationZ(eyeYaw).multiply(new Matrix4().makeRotationX(eyePitch));
    put(
      `eye${k}`,
      head
        .clone()
        .multiply(r(`eye${k}`))
        .multiply(aim),
    );
    const lid = new Matrix4().makeRotationY(SIGN[k] * 0.1 * Math.min(1, lids));
    lid.multiply(new Matrix4().makeRotationX(0.12 * lids));
    put(
      `lid${k}`,
      head
        .clone()
        .multiply(r(`lid${k}`))
        .multiply(lid),
    );
  }
  const cloth = (where: Numbers, turn: Numbers, size: Numbers) =>
    new Matrix4().compose(vector(where), new Quaternion().fromArray([...turn]), vector(size));
  put('held', cloth(s.looseAt, s.looseTurn, s.looseSize));
  put('folded', cloth(s.foldedAt, s.foldedTurn, [1, 1, 1]));
  return out;
}

/** The hand where it is asked to be, or carried along by his head or chest, or part of the way. */
function follow(hand: Matrix4, by: Matrix4, part: number) {
  if (part === 0) return hand;
  const carried = by.clone().multiply(hand);
  const p = place(hand).lerp(place(carried), part);
  const a = new Quaternion().setFromRotationMatrix(hand);
  return new Matrix4().compose(p, a.slerp(new Quaternion().setFromRotationMatrix(carried), part), new Vector3(1, 1, 1));
}

const DEGREES = 180 / Math.PI;
export interface Joints {
  /** Forearm: 0 is thumb on top, above 0 palm up, below 0 palm down. People reach about 90 each way. */
  turned: number;
  /** Between forearm and hand. */
  wrist: number;
  /** 0 is a straight arm. */
  elbow: number;
  /** The head against the chest, to the side and down. */
  neckTurn: number;
  neckBow: number;
}

/** What the joints of one side do, in degrees, to compare with what a body can do. */
export function joints(bones: Bones, k: Side): Joints {
  const col = (name: string, i: number) => new Vector3().setFromMatrixColumn(bone(bones, name), i).normalize();
  const elbow = place(bone(bones, `fore${k}`));
  const wrist = place(bone(bones, `hand${k}`));
  const z = wrist.clone().sub(elbow).normalize();
  const flat = (v: Vector3) => v.addScaledVector(z, -v.dot(z)).normalize();
  const top = flat(place(bone(bones, `upper${k}`)).sub(elbow));
  const thumb = flat(col(`hand${k}`, 0).multiplyScalar(-SIGN[k]));
  const out = new Vector3().crossVectors(top, z).multiplyScalar(SIGN[k]);
  const front = col('head', 1)
    .applyMatrix4(turnOf(bone(bones, 'chest')).invert())
    .negate();
  return {
    turned: Math.atan2(thumb.dot(out), thumb.dot(top)) * DEGREES,
    wrist: z.angleTo(col(`hand${k}`, 2)) * DEGREES,
    elbow: col(`upper${k}`, 2).angleTo(z) * DEGREES,
    neckTurn: Math.atan2(front.x, -front.y) * DEGREES,
    neckBow: Math.asin(limit(-front.z, 1)) * DEGREES,
  };
}
