/** Where you see him from, and how much of the room fits on the screen. */
import { type PerspectiveCamera, Vector3 } from 'three';
import { smooth } from './gestures.ts';

interface View {
  at: Vector3;
  to: Vector3;
}
// Upright screens: the camera of the approved close pictures (docs/design/art/home.py), and the part of the picture that
// the screen Practice shows. Lying ones: the approved wide pictures, as on the screen PracticeLaptop.
const CLOSE = {
  low: { at: new Vector3(-0.46, 1.33, 1.94), to: new Vector3(0.05, 1.1, -0.1) },
  high: { at: new Vector3(-0.42, 1.24, 1.7), to: new Vector3(0.05, 1.1, -0.1) },
};
const WIDE = {
  low: { at: new Vector3(0.1, 1.42, 4.05), to: new Vector3(0.14, 1.0, -0.4) },
  high: { at: new Vector3(0.1, 1.2, 3.7), to: new Vector3(0.14, 0.98, -0.4) },
};
const CLOSE_PICTURE = { height: 662.5 / 560, top: 11 / 560, shape: 960 / 1060, field: 34.49 };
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
  const { height: tall, top, shape, field } = CLOSE_PICTURE;
  if (wide === 0) {
    const full = height * tall;
    camera.fov = field;
    camera.aspect = shape;
    camera.setViewOffset(full * shape, full, (full * shape - width) / 2, height * top, width, height);
  } else {
    // The close picture shows a little less than its whole height. On a screen wider than the wide picture, the picture
    // keeps its sides and loses some of its top and bottom: beyond its sides the wall would end.
    const part = Math.tan((field / 2) * (Math.PI / 180)) / tall;
    const half = part + (Math.tan((WIDE_FIELD / 2) * (Math.PI / 180)) - part) * wide;
    const shapeNow = width / height;
    camera.clearViewOffset();
    camera.fov = 2 * Math.atan(half * Math.min(1, WIDE_SHAPE / shapeNow)) * (180 / Math.PI);
    camera.aspect = shapeNow;
  }
  camera.updateProjectionMatrix();
}
