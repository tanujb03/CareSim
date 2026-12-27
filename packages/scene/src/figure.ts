import {
  type Bone,
  type Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  type SkinnedMesh,
  type Vector3,
} from 'three';
import { type Bones, bone, solve } from './body.ts';
import type { Stance } from './stance.ts';

/** The files have y up, the scripts in art/ z up. */
const Z_UP = new Matrix4().makeRotationX(Math.PI / 2);
const EYELIDS_SHUT = 6.2;

/** Mr. Joshi's skeleton at rest, in the space of the scripts in art/. Parents come before their children. */
export function skeleton(root: Object3D) {
  const bones: { node: Object3D; parent: string }[] = [];
  const rest: Bones = new Map();
  root.traverse((o) => {
    if (!(o as Bone).isBone) return;
    const parent = o.parent && rest.has(o.parent.name) ? o.parent.name : '';
    const own = new Matrix4().compose(o.position, o.quaternion, o.scale);
    rest.set(o.name, (parent ? bone(rest, parent) : Z_UP).clone().multiply(own));
    if (parent) bones.push({ node: o, parent });
  });
  return { bones, rest };
}

export class Figure {
  private readonly bones: { node: Object3D; parent: string }[];
  private readonly rest: Bones;
  private readonly faces: SkinnedMesh[] = [];
  /** The loose and the folded towel. Only one is drawn. */
  private readonly loose: Object3D;
  private readonly folded: Object3D;

  constructor(root: Object3D) {
    ({ bones: this.bones, rest: this.rest } = skeleton(root));
    const towels = new Map<string, Object3D>();
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      if (o.morphTargetInfluences) this.faces.push(o as SkinnedMesh);
      towels.set(o.name.replace(/[\d_].*/, ''), o);
    });
    const loose = towels.get('held');
    const folded = towels.get('folded');
    if (!loose || !folded) throw new Error('joshi.glb should have two towels');
    this.loose = loose;
    this.folded = folded;
  }

  /** Puts him into this stance. A blink runs from 0 to 1, a breath from -1 to 1. */
  place(stance: Stance, folded: boolean, eye: Vector3, alive: { blink: number; breath: number }) {
    const [hunch = 0, lean = 0, sway = 0, shrug = 0] = stance.body;
    const [lids = 0, worry = 0] = stance.face;
    const now = solve(
      this.rest,
      {
        ...stance,
        body: [hunch + alive.breath * 0.1, lean, sway, shrug + alive.breath * 0.1],
        face: [Math.max(lids, alive.blink * EYELIDS_SHUT), worry],
      },
      eye.clone().applyMatrix4(Z_UP),
    );
    for (const { node, parent } of this.bones) {
      const own = bone(now, parent).clone().invert().multiply(bone(now, node.name));
      own.decompose(node.position, node.quaternion, node.scale);
    }
    this.loose.visible = !folded;
    this.folded.visible = folded;
    for (const face of this.faces) face.morphTargetInfluences?.fill(worry);
  }
}

/** Gives every mesh under root the material that make() returns, and throws the file's own away. */
export function dress(root: Object3D, make: (from: MeshStandardMaterial) => Material) {
  const made = new Map<Material, Material>();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const old = o.material as Material;
    if (!(old instanceof MeshStandardMaterial)) throw new Error(`${o.name} has an unexpected material`);
    let next = made.get(old);
    if (!next) {
      next = make(old);
      made.set(old, next);
    }
    o.material = next;
    // His bones move him far from where the file says he is.
    o.frustumCulled = false;
  });
  for (const old of made.keys()) old.dispose();
}
