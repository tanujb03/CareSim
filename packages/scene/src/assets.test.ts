import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { ASSETS, BUDGET, FILES, measure } from '../tools/measure.mjs';
import { STILLS } from './stills.gen.ts';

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

test('INV-19 every still picture is there and small, and none is left over', () => {
  const sizes = Object.values(STILLS).map((url) => statSync(fileURLToPath(url)).size);
  // Those of a visit, and two of the whole room for the landing page on a phone.
  expect(sizes).toHaveLength(128 + 2);
  expect(Math.max(...sizes)).toBeLessThanOrEqual(60_000);
  expect(readdirSync(`${ASSETS}stills`)).toHaveLength(sizes.length);
});

test('the sound of the room is at most 600 KB, and every recording in it is credited', () => {
  const sounds = readdirSync(`${ASSETS}sound`);
  const sizes = sounds.map((name) => statSync(`${ASSETS}sound/${name}`).size);
  expect(sounds).toHaveLength(6);
  expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(600_000);
  const credits = readFileSync(`${ASSETS}../../../art/CREDITS.md`, 'utf8');
  for (const name of sounds) expect(credits, name).toContain(`\`${name}\``);
});
