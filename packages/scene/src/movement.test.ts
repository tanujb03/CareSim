import { TIME } from '@caresim/ui';
import { expect, test } from 'vitest';
import { blink, glance, glancing, poseFor, poseStep } from './movement.ts';

const tenMinutes = Array.from({ length: 7200 }, (_, i) => i * TIME.frame);

test('the clay changes 12 times a second', () => {
  const steps = new Set(Array.from({ length: 1000 }, (_, ms) => poseStep(ms)));
  expect(steps.size).toBe(Math.ceil(1000 / TIME.frame));
});

test('his large movements change at every picture, even between two steps of the clay', () => {
  const turning = Array.from({ length: 60 }, (_, i) => poseFor(0.8 + i / 1000).part);
  expect(new Set(turning).size).toBe(60);
  const start = tenMinutes.find((ms) => glancing(ms, 0)) ?? 0;
  expect(glance(start + 5, 0).part).not.toBe(glance(start + 10, 0).part);
});

test('trust moves him from wary to open hands, without a jump', () => {
  expect(poseFor(0)).toEqual({ from: 'wary', to: 'wary', part: 1 });
  expect(poseFor(0.5)).toMatchObject({ to: 'looks_up', part: 1 });
  expect(poseFor(1)).toMatchObject({ to: 'open_hands', part: 1 });
  expect(poseFor(0.5001)).toMatchObject({ from: 'looks_up', to: 'settled' });
  expect(poseFor(0.5001).part).toBeLessThan(0.001);
  expect(poseFor(-3)).toEqual(poseFor(0));
  expect(poseFor(9)).toEqual(poseFor(1));
});

test('he glances away only while he is wary, and always comes back', () => {
  const wary = tenMinutes.map((ms) => glance(ms, 0));
  expect(new Set(wary.filter((g) => g.part === 1).map((g) => g.pose))).toEqual(
    new Set(['looks_to_window', 'looks_down']),
  );
  expect(wary.filter((g) => g.part === 0).length).toBeGreaterThan(wary.length / 3);
  expect(tenMinutes.every((ms) => glance(ms, 0.5).part === 0)).toBe(true);
});

test('his eyes are open nearly all the time', () => {
  const shut = tenMinutes.filter((ms) => blink(ms) > 0).length / tenMinutes.length;
  expect(shut).toBeGreaterThan(0.02);
  expect(shut).toBeLessThan(0.08);
});
