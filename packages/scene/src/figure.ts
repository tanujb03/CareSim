import {
  type AnimationClip,
  type Bone,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  type SkinnedMesh,
  Vector3,
} from 'three';
import { type PoseName, poseFor } from './movement.ts';

interface Place {
  position: Vector3;
  turn: Quaternion;
  scale: Vector3;
}

const X = new Vector3(1, 0, 0);
const TOWEL = /^(held|folded)/;
const EYELIDS_SHUT = 0.75;

/** Mr. Joshi's skeleton and his six poses, read from the finished file. */
export class Figure {
  private readonly bones: { bone: Object3D; poses: Map<string, Place> }[] = [];
  private readonly faces: SkinnedMesh[] = [];
  private readonly worry: Record<string, number>;
  /** The held and the folded towel. Only one is drawn. */
  private readonly towels: Object3D[] = [];

  constructor(root: Object3D, clips: AnimationClip[]) {
    let worry: Record<string, number> | undefined;
    root.traverse((o) => {
      if (typeof o.userData.worry === 'string') worry = JSON.parse(o.userData.worry);
      if (o instanceof Mesh && o.morphTargetInfluences) this.faces.push(o as SkinnedMesh);
      if (o instanceof Mesh && TOWEL.test(o.name)) this.towels.push(o);
      if ((o as Bone).isBone) {
        const poses = new Map<string, Place>();
        for (const clip of clips) {
          const values = (what: string) => clip.tracks.find((t) => t.name === `${o.name}.${what}`)?.values;
          const p = values('position');
          const q = values('quaternion');
          const s = values('scale');
          poses.set(clip.name, {
            position: p ? new Vector3().fromArray(p) : o.position.clone(),
            turn: q ? new Quaternion().fromArray(q) : o.quaternion.clone(),
            scale: s ? new Vector3().fromArray(s) : o.scale.clone(),
          });
        }
        this.bones.push({ bone: o, poses });
      }
    });
    if (!worry || clips.length === 0) throw new Error('joshi.glb has no poses');
    if (this.towels.length !== 2) throw new Error('joshi.glb should have two towels');
    this.worry = worry;
  }

  /** Puts him where this much trust, a glance, a blink and his breath say. */
  place(warmth: number, extra: { glance: { pose: PoseName; part: number }; blink: number; breath: number }) {
    const { from, to, part } = poseFor(warmth);
    const { glance } = extra;
    const turn = new Quaternion();
    for (const { bone, poses } of this.bones) {
      const a = poses.get(from);
      const b = poses.get(to);
      const g = poses.get(glance.pose);
      if (!a || !b || !g) throw new Error(`No pose for ${bone.name}`);
      bone.position.copy(a.position).lerp(b.position, part).lerp(g.position, glance.part);
      bone.quaternion.copy(a.turn).slerp(b.turn, part).slerp(g.turn, glance.part);
      // The held and the folded towel take each other's place in one step, as in stop-motion.
      bone.scale.copy(part < 0.5 ? a.scale : b.scale);
      if (TOWEL.test(bone.name)) {
        const name = bone.name.replace(/\d.*|_.*/, '');
        for (const towel of this.towels) if (towel.name.startsWith(name)) towel.visible = bone.scale.x > 0.5;
      }
      if (bone.name === 'chest') bone.quaternion.multiply(turn.setFromAxisAngle(X, extra.breath * 0.007));
      if (bone.name === 'head') bone.quaternion.multiply(turn.setFromAxisAngle(X, extra.breath * -0.004));
      if (bone.name.startsWith('lid')) bone.quaternion.multiply(turn.setFromAxisAngle(X, extra.blink * EYELIDS_SHUT));
    }
    const worried = (this.worry[from] ?? 0) * (1 - part) + (this.worry[to] ?? 0) * part;
    for (const face of this.faces) face.morphTargetInfluences?.fill(worried);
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
