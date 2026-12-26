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
const CLOSE_FIELD = 29.41;
/** On an upright screen the strip of paper covers the lowest part. So he sits higher, and his hands stay above it. */
const LOWER = 0.078;
const WIDE_SHAPE = 16 / 9;
const WIDE_FIELD = 31.42;

const view = (from: { low: View; high: View }, warmth: number): View => ({
  at: from.low.at.clone().lerp(from.high.at, warmth),
  to: from.low.to.clone().lerp(from.high.to, warmth),
});

/** 0 on an upright screen, 1 on a lying one, and in between on one that is nearly square. */
export const wideness = (width: number, height: number) => smooth(0.95, 1.5, width / height);

/** Points the camera. Low trust: higher and further away. High trust: level and closer. */
export function point(camera: PerspectiveCamera, size: { width: number; height: number }, warmth: number) {
  const wide = wideness(size.width, size.height);
  const a = view(CLOSE, warmth);
  const b = view(WIDE, warmth);
  camera.position.copy(a.at.lerp(b.at, wide));
  camera.lookAt(a.to.lerp(b.to, wide));
}

/** How much the camera takes in. Only needed when the size of the screen changes. */
export function frame(camera: PerspectiveCamera, { width, height }: { width: number; height: number }) {
  const wide = wideness(width, height);
  const half = (field: number) => Math.tan((field / 2) * (Math.PI / 180));
  const shape = width / height;
  // A screen wider than the wide picture keeps its sides and loses some of its top and bottom: beyond its sides the wall
  // would end.
  const tall = between(half(CLOSE_FIELD), half(WIDE_FIELD), wide) * Math.min(1, WIDE_SHAPE / shape);
  camera.fov = 2 * Math.atan(tall) * (180 / Math.PI);
  camera.aspect = shape;
  camera.setViewOffset(width, height, 0, height * LOWER * (1 - wide), width, height);
  camera.updateProjectionMatrix();
}
