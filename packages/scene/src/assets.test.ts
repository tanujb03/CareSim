import { expect, test } from 'vitest';
import { BUDGET, FILES, measure } from '../tools/measure.mjs';

const files = await Promise.all(FILES.map((name: string) => measure(name)));
const total = (key: 'bytes' | 'drawCalls') => files.reduce((sum, f) => sum + f[key], 0);
const file = (name: string) => files.find((f) => f.name === name);

test('one room stays inside its budget', () => {
  expect(total('bytes')).toBeLessThanOrEqual(BUDGET.bytes);
  expect(total('drawCalls')).toBeLessThanOrEqual(BUDGET.drawCalls);
  expect(file('room.glb')?.triangles).toBeLessThanOrEqual(BUDGET.room);
  expect(file('joshi.glb')?.triangles).toBeLessThanOrEqual(BUDGET.joshi);
});

test('nobody downloads poses in the file: they are worked out in src/poses.ts', () => {
  expect(file('joshi.glb')?.poses).toEqual([]);
});
