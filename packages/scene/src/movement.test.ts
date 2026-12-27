import { TIME } from '@caresim/ui';
import { expect, test } from 'vitest';
import { blink, glance, glancing, poseStep } from './movement.ts';

const tenMinutes = Array.from({ length: 7200 }, (_, i) => i * TIME.frame);

test('the clay changes 12 times a second', () => {
  const steps = new Set(Array.from({ length: 1000 }, (_, ms) => poseStep(ms)));
  expect(steps.size).toBe(Math.ceil(1000 / TIME.frame));
});

test('he glances away only while he is wary, and always comes back', () => {
  const wary = tenMinutes.map((ms) => glance(ms, 0));
  expect(new Set(wary.filter((g) => g.part === 1).map((g) => g.pose))).toEqual(
    new Set(['looks_to_window', 'looks_down']),
  );
  expect(wary.filter((g) => g.part === 0).length).toBeGreaterThan(wary.length / 3);
  expect(tenMinutes.every((ms) => glance(ms, 0.5).part === 0)).toBe(true);
  // A glance is a large movement: it changes at every picture, even between two steps of the clay.
  const start = tenMinutes.find((ms) => glancing(ms, 0)) ?? 0;
  expect(glance(start + 5, 0).part).not.toBe(glance(start + 10, 0).part);
});

test('his eyes are open nearly all the time', () => {
  const shut = tenMinutes.filter((ms) => blink(ms) > 0).length / tenMinutes.length;
  expect(shut).toBeGreaterThan(0.02);
  expect(shut).toBeLessThan(0.08);
});
