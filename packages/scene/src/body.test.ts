import { readFileSync } from 'node:fs';
import type { Node } from '@gltf-transform/core';
import { Bone, type Object3D, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { ASSETS, io } from '../tools/measure.mjs';
import { Actor } from './actor.ts';
import { type Bones, bone, joints, SIDES, solve } from './body.ts';
import { skeleton } from './figure.ts';
import { GESTURES } from './gestures.ts';
import { POSES, withTrust } from './poses.ts';

const file = (await (await io()).readBinary(readFileSync(`${ASSETS}joshi.glb`))).getRoot();
const copy = (node: Node): Object3D => {
  const o = new Bone();
  o.name = node.getName();
  if (o.name === 'joshi') Object.assign(o, { isBone: false });
  o.position.fromArray(node.getTranslation());
  o.quaternion.fromArray(node.getRotation());
  o.scale.fromArray(node.getScale());
  for (const child of node.listChildren()) if (!child.getMesh()) o.add(copy(child));
  return o;
};
const top = file.listNodes().find((n) => n.getName() === 'joshi');
if (!top) throw new Error('joshi.glb has no skeleton');
const { rest } = skeleton(copy(top));
const EYE = new Vector3(-0.44, -1.8, 1.28);

interface Moment {
  what: string;
  bones: Bones;
}
/** Every way from one pose to another, and every gesture in every pose, 25 moments each. */
function* everyMoment(): Generator<Moment> {
  const go = function* (what: string, actor: Actor, ms: number, warmth: number) {
    for (let i = 0; i <= 24; i++) {
      const { stance } = actor.at((ms * i) / 24);
      yield { what: `${what}, ${i} of 24`, bones: solve(rest, withTrust(stance, warmth), EYE) };
    }
  };
  for (const [n, from] of POSES.entries())
    for (const [m, to] of POSES.entries()) {
      if (from === to) continue;
      const actor = new Actor();
      actor.cue(from, 0, n / 13);
      actor.cue(to, 0, m / 13);
      yield* go(`${from} to ${to}`, actor, 2800, m / 13);
    }
  for (const [n, pose] of POSES.entries())
    for (const [gesture, { ms }] of Object.entries(GESTURES)) {
      const actor = new Actor();
      actor.cue(pose, 0, n / 13);
      actor.cue(gesture, 0, n / 13);
      yield* go(`${gesture} in ${pose}`, actor, ms, n / 13);
    }
}

// What an old man's joints can do, in degrees. A forearm turns about 90 each way.
const LIMITS = { turned: 95, wrist: 75, elbow: 148, neckTurn: 72, neckBow: 48 } as const;

test('no joint of his goes further than a body can, in any pose, gesture or way between them', () => {
  const worst = Object.fromEntries(Object.keys(LIMITS).map((k) => [k, { most: 0, what: '' }]));
  for (const { what, bones } of everyMoment())
    for (const k of SIDES)
      for (const [name, value] of Object.entries(joints(bones, k))) {
        const w = worst[name];
        if (w && Math.abs(value) > w.most) Object.assign(w, { most: Math.abs(value), what: `${k}, ${what}` });
      }
  const tooFar = Object.entries(worst).filter(([name, w]) => w.most > LIMITS[name as keyof typeof LIMITS]);
  expect(tooFar).toEqual([]);
});

test('his hands reach where they are asked to go, and never sink into his chest or head', () => {
  const bad = new Map<string, string>();
  for (const { what, bones } of everyMoment())
    for (const k of SIDES) {
      const at = (name: string) => new Vector3().setFromMatrixPosition(bone(bones, name));
      const reach = at(`fore${k}`).distanceTo(at(`hand${k}`)) - at(`fore${k}`).distanceTo(at(`wrist${k}`));
      if (Math.abs(reach) > 0.001 || at(`upper${k}`).distanceTo(at(`hand${k}`)) > 0.553)
        bad.set(
          `${what.split(',')[0]} ${k} reach`,
          `${at(`upper${k}`)
            .distanceTo(at(`hand${k}`))
            .toFixed(3)} ${what}`,
        );
      // His chest as an egg, from art/joshi.py: 0.2 m wide to each side with the sweater, 0.18 deep.
      for (const name of [`hand${k}`, `finger${k}`, `tip${k}`]) {
        const p = at(name).applyMatrix4(bone(bones, 'chest').clone().invert());
        const deep = Math.hypot(p.x / 0.215, p.y / 0.185, (p.z - 0.05) / 0.3);
        if (deep < 1) bad.set(`${what.split(',')[0]} ${k} chest`, `${name} ${deep.toFixed(2)} ${what}`);
        const h = at(name).applyMatrix4(bone(bones, 'head').clone().invert());
        const skull = Math.hypot(h.x / 0.11, (h.y + 0.02) / 0.115, (h.z - 0.11) / 0.13);
        if (skull < 1) bad.set(`${what.split(',')[0]} ${k} head`, `${name} ${skull.toFixed(2)} ${what}`);
      }
    }
  expect([...bad]).toEqual([]);
});
