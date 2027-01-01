/** Where you see him from, and how much of the room fits on the screen. */
import { type PerspectiveCamera, Vector3 } from 'three';
import { smooth } from './gestures.ts';
import { between } from './movement.ts';

interface View {
  at: Vector3;
  to: Vector3;
}
// Upright screens: the camera of the approved close pictures (docs/design/art/home.py). Lying ones: the approved wide pictures, as on the screen PracticeLaptop.
const CLOSE = {
  low: { at: new Vector3(-0.46, 1.33, 1.94), to: new Vector3(0.05, 1.1, -0.1) },
  high: { at: new Vector3(-0.42, 1.24, 1.7), to: new Vector3(0.05, 1.1, -0.1) },
};
const WIDE = {
  low: { at: new Vector3(0.1, 1.42, 4.05), to: new Vector3(0.14, 1.0, -0.4) },
  high: { at: new Vector3(0.1, 1.2, 3.7), to: new Vector3(0.14, 0.98, -0.4) },
};
// Down at his level: as high as his eyes, and near enough to talk quietly.
const BESIDE = {
  close: { at: new Vector3(-0.38, 1.235, 1.44), to: new Vector3(0.03, 1.15, -0.1) },
  wide: { at: new Vector3(0.0, 1.19, 2.95), to: new Vector3(0.08, 1.03, -0.4) },
};
const CLOSE_FIELD = 29.41;
/** On an upright screen the strip of paper covers the lowest part. So he sits higher, and his hands stay above it. */
const LOWER = 0.078;
const WIDE_SHAPE = 16 / 9;
const WIDE_FIELD = 31.42;
/** An upright screen that shows the whole room looks a little to the left: he and the portrait are both in it. */
const ASIDE = 0.096;

const view = (from: { low: View; high: View }, warmth: number): View => ({
  at: from.low.at.clone().lerp(from.high.at, warmth),
  to: from.low.to.clone().lerp(from.high.to, warmth),
});

/** 0 on an upright screen, 1 on a lying one, and in between on one that is nearly square. */
export const wideness = (width: number, height: number) => smooth(0.9, 1.25, width / height);

/**
 * Points the camera. Low trust: higher and further away. High trust: level and closer. "down" runs from 0 to 1 while
 * you come down to his level. "whole" is 1 while an upright screen shows the room as a lying one does.
 */
export function point(
  camera: PerspectiveCamera,
  size: { width: number; height: number },
  warmth: number,
  down = 0,
  whole = 0,
) {
  const wide = Math.max(whole, wideness(size.width, size.height));
  const a = view(CLOSE, warmth);
  const b = view(WIDE, warmth);
  a.at.lerp(b.at, wide);
  a.to.lerp(b.to, wide);
  if (down > 0) {
    // As somebody sits down on a stool: first lower, then nearer, and slow at both ends.
    const at = BESIDE.close.at.clone().lerp(BESIDE.wide.at, wide);
    const lower = smooth(0, 0.8, down);
    const nearer = smooth(0.2, 1, down);
    a.at.set(between(a.at.x, at.x, nearer), between(a.at.y, at.y, lower), between(a.at.z, at.z, nearer));
    a.to.lerp(BESIDE.close.to.clone().lerp(BESIDE.wide.to, wide), smooth(0, 1, down));
  }
  camera.position.copy(a.at);
  camera.lookAt(a.to);
}

/** How much the camera takes in. Only needed when the size of the screen changes, or "whole". */
export function frame(camera: PerspectiveCamera, { width, height }: { width: number; height: number }, whole = 0) {
  const own = wideness(width, height);
  const wide = Math.max(whole, own);
  const half = (field: number) => Math.tan((field / 2) * (Math.PI / 180));
  const shape = width / height;
  // A screen wider than the wide picture keeps its sides and loses some of its top and bottom: beyond its sides the wall
  // would end.
  const tall = between(half(CLOSE_FIELD), half(WIDE_FIELD), wide) * Math.min(1, WIDE_SHAPE / shape);
  camera.fov = 2 * Math.atan(tall) * (180 / Math.PI);
  camera.aspect = shape;
  camera.setViewOffset(width, height, -height * ASIDE * (wide - own), height * LOWER * (1 - wide), width, height);
  camera.updateProjectionMatrix();
}
