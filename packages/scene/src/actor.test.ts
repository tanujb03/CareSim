import { readdirSync, readFileSync } from 'node:fs';
import { TIME } from '@caresim/ui';
import { PerspectiveCamera } from 'three';
import { expect, test } from 'vitest';
import { Actor } from './actor.ts';
import { frame, point } from './camera.ts';
import { isGesture, isPose, WAITS_FOR_S5_08 } from './cues.ts';
import { GESTURES, type GestureName } from './gestures.ts';
import { noticing, POSES, STEPS, stepOf, warmthOf, withTrust } from './poses.ts';
import { soundAt } from './sound.ts';
import type { Stance } from './stance.ts';

const FIVE = [0, 0.25, 0.5, 0.75, 1];
const LONG = 1e5;
const sitting = (cue: string | undefined, warmth = 0.5) => {
  const actor = new Actor();
  actor.cue(cue, 0, warmth);
  return actor;
};
const farthest = (a: Stance, b: Stance) =>
  Math.max(
    ...(Object.keys(a) as (keyof Stance)[]).flatMap((k) => {
      // A turn and its negative are the same turn.
      const same = k.includes('urn') && a[k].reduce((n, v, i) => n + v * (b[k][i] ?? 0), 0) < 0 ? -1 : 1;
      return a[k].map((v, i) => Math.abs(v * same - (b[k][i] ?? 0)));
    }),
  );

test('he has 14 poses and 10 gestures', () => {
  expect(new Set(POSES).size).toBe(14);
  expect(Object.keys(GESTURES)).toHaveLength(10);
  expect(POSES.filter(isGesture)).toEqual([]);
});

test('INV-01 the five moods of the API are the five steps of the room, and nothing between them', () => {
  expect([1, 2, 3, 4, 5].map(warmthOf)).toEqual(FIVE);
  expect([1, 2, 3, 4, 5].map((mood) => stepOf(warmthOf(mood)))).toEqual([0, 1, 2, 3, 4]);
});

const CONTENT = `${import.meta.dirname}/../../../content/scenarios/`;
interface Scene {
  content: { stages: { cue?: string; nudge?: { cue: string } }[]; characters: { id: string }[] };
}
test('every cue of every scenario has a pose or a gesture, or waits for S5-08 by name', () => {
  const missing: string[] = [];
  for (const file of readdirSync(CONTENT)) {
    const { stages, characters } = (JSON.parse(readFileSync(CONTENT + file, 'utf8')) as Scene).content;
    const waits = WAITS_FOR_S5_08[file.replace('.json', '')];
    // Only Mr. Joshi has a figure. Nobody else may borrow his body because a cue has the same name.
    expect(waits === undefined, file).toBe(characters.some((c) => c.id === 'joshi'));
    for (const cue of stages.flatMap((s) => [s.cue, s.nudge?.cue]))
      if (cue && !(waits ? waits.includes(cue) : isPose(cue) || isGesture(cue))) missing.push(`${file}: ${cue}`);
  }
  expect(missing).toEqual([]);
});

test('each of the five steps of trust has its own pose, and more trust is less hunched and less worried', () => {
  const five = FIVE.map((w) => withTrust(sitting(undefined, w).at(LONG, w, true).stance, w));
  expect(new Set(STEPS).size).toBe(5);
  for (const [i, s] of five.entries()) {
    const before = five[i - 1];
    if (!before) continue;
    expect(s.body[0]).toBeLessThan(before.body[0] ?? 0);
    expect(s.face[1]).toBeLessThan(before.face[1] ?? 0);
  }
  // Wary he looks away. From the second step on he looks at you.
  expect(five.map((s) => s.look[2])).toEqual([0, 1, 1, 1, 1]);
});

test('no movement jumps, from any pose to any other', () => {
  for (const from of POSES)
    for (const to of POSES) {
      const actor = sitting(from);
      actor.cue(to, LONG, 0.5);
      let before = actor.at(LONG, 1, true).stance;
      for (let ms = 1000 / 60; ms < 3000; ms += 1000 / 60) {
        const now = actor.at(LONG + ms, 1, true).stance;
        expect(farthest(before, now), `${from} to ${to} at ${Math.round(ms)} ms`).toBeLessThan(0.075);
        before = now;
      }
      expect(actor.moves(LONG + 3000)).toBe(false);
    }
});

test('a new cue in the middle of a movement or a gesture does not make him jump', () => {
  const actor = sitting('settled');
  actor.cue('wipes_eyes', LONG, 0.75);
  const before = actor.at(LONG + 1200, 1).stance;
  actor.cue('wary', LONG + 1200, 0);
  expect(farthest(before, actor.at(LONG + 1200, 1).stance)).toBeLessThan(1e-9);
});

test('the loose and the folded towel change over only while both lie in the same place under his hands', () => {
  for (const [from, to] of [
    ['wary', 'settled'],
    ['open_hands', 'wary'],
  ] as const) {
    const actor = sitting(from);
    actor.cue(to, LONG, 0.5);
    let change = 0;
    for (let ms = 1; ms < 3000; ms++)
      if (actor.at(LONG + ms).folded !== actor.at(LONG + ms - 1).folded) {
        change++;
        const { looseAt, foldedAt, atR, atL } = actor.at(LONG + ms).stance;
        const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, i) => v - (b[i] ?? 0)));
        expect(apart(looseAt, foldedAt)).toBeLessThan(0.01);
        expect(apart(atR, foldedAt)).toBeLessThan(0.13);
        expect(apart(atL, foldedAt)).toBeLessThan(0.13);
      }
    expect(change).toBe(1);
  }
});

test('a look to the window or the floor leaves his hands and the towel where they are', () => {
  for (const cue of ['looks_to_window', 'looks_down', 'listens'] as const) {
    const actor = sitting('open_hands');
    const { atR, foldedAt } = actor.at(LONG).stance;
    actor.cue(cue, LONG, 1);
    expect(actor.at(2 * LONG)).toMatchObject({ stance: { atR, foldedAt }, towel: 'aside' });
  }
});

test('a gesture ends where it began, and the same one can be played again', () => {
  for (const gesture of Object.keys(GESTURES) as GestureName[])
    for (const pose of POSES) {
      const actor = sitting(pose);
      const before = actor.at(LONG, 1, true).stance;
      for (const start of [LONG, 2 * LONG]) {
        actor.cue(gesture, start, 0.5);
        expect(farthest(before, actor.at(start + GESTURES[gesture].ms / 3, 1).stance)).toBeGreaterThan(0.01);
        expect(farthest(before, actor.at(start + GESTURES[gesture].ms, 1).stance)).toBeLessThan(1e-9);
      }
    }
});

test('with less movement he is there at once, and a gesture is one still moment', () => {
  const actor = sitting('wary');
  actor.cue('open_hands', LONG, 1, true);
  expect(farthest(actor.at(LONG, 1, true).stance, sitting('open_hands').at(LONG, 1, true).stance)).toBeLessThan(1e-9);
  actor.cue('greets', LONG, 1, true);
  const shown = actor.at(LONG, 1, true).stance;
  expect(farthest(shown, actor.at(LONG + 900, 1, true).stance)).toBe(0);
  expect(actor.ended(LONG + GESTURES.greets.ms - 1)).toBe(false);
  expect(actor.ended(LONG + GESTURES.greets.ms)).toBe(true);
  actor.rest();
  expect(farthest(shown, actor.at(LONG, 1, true).stance)).toBeGreaterThan(0.1);
});

test('with a name nobody knows he keeps his last pose, or sits as his trust says if it is the first', () => {
  const actor = sitting('leans_in');
  const before = actor.at(LONG, 1, true);
  actor.cue('reaches_for_the_chair', LONG, 0);
  expect(actor.at(LONG, 1, true)).toEqual(before);
  expect(actor.at(2 * LONG, 1, true)).toEqual(before);
  expect(sitting('reaches_for_the_chair', 1).at(LONG, 1, true)).toEqual(sitting(undefined, 1).at(LONG, 1, true));
});

test('light and pose take the time of the design, the towel a little more', () => {
  const actor = sitting('wary');
  actor.cue('looks_up', LONG, 0.5);
  expect([TIME.mood - 1, TIME.mood].map((ms) => actor.moves(LONG + ms))).toEqual([true, false]);
  actor.cue('open_hands', 2 * LONG, 1);
  expect(actor.moves(2 * LONG + 2 * TIME.mood)).toBe(false);
});

test('more trust brings you closer and lower, on every shape of screen', () => {
  for (const size of [
    { width: 390, height: 520 },
    { width: 800, height: 700 },
    { width: 1280, height: 696 },
  ]) {
    const camera = new PerspectiveCamera();
    const [low, high] = [0, 1].map((w) => {
      point(camera, size, w);
      return camera.position.clone();
    });
    expect(high?.y).toBeLessThan(low?.y ?? 0);
    expect(high?.z).toBeLessThan(low?.z ?? 0);
  }
});

test('no screen sees past the end of the wall', () => {
  for (const [width, height] of [
    [640, 360],
    [1280, 696],
    [2560, 1080],
    [900, 800],
    [1024, 768],
  ] as const)
    for (const warmth of [0, 1]) {
      const camera = new PerspectiveCamera();
      frame(camera, { width, height });
      point(camera, { width, height }, warmth);
      // The back wall is 1.35 m behind the middle of the room, and ends 3.05 m to the right.
      const across = Math.tan((camera.fov / 2) * (Math.PI / 180)) * camera.aspect * (camera.position.z + 1.35);
      expect(camera.position.x + across, `${width} x ${height}`).toBeLessThan(3.05);
    }
});

test('the sound follows his trust: clock and traffic when he is wary, radio, birds and fan when he trusts you', () => {
  expect(soundAt(0)).toEqual({ clock: 1, traffic: 1, radio: 0, birds: 0, fan: 0 });
  expect(soundAt(1)).toEqual({ clock: 0, traffic: 0, radio: 1, birds: 1, fan: 1 });
  expect(FIVE.map((w) => soundAt(w).radio)).toEqual(FIVE.map((w) => soundAt(w).radio).sort());
});

test('coming down to his level goes only down and nearer, softly, and ends at the height of his eyes', () => {
  for (const size of [
    { width: 390, height: 520 },
    { width: 1280, height: 696 },
  ])
    for (const warmth of FIVE) {
      const camera = new PerspectiveCamera();
      const way = Array.from({ length: 97 }, (_, i) => {
        point(camera, size, warmth, i / 96);
        return camera.position.clone();
      });
      const steps = way.slice(1).map((p, i) => p.clone().sub(way[i] ?? p));
      for (const s of steps) {
        expect(s.y).toBeLessThanOrEqual(1e-9);
        expect(s.z).toBeLessThanOrEqual(1e-9);
        // 96 pictures in 1.6 seconds: never faster than 1.5 metres a second, or it would feel like falling.
        expect(s.length()).toBeLessThan(0.025);
      }
      expect(steps[0]?.length()).toBeLessThan(0.002);
      expect(steps.at(-1)?.length()).toBeLessThan(0.002);
      expect(Math.abs((way.at(-1)?.y ?? 0) - 1.25)).toBeLessThan(0.07);
    }
});

test('he notices: in every pose he looks at you once you are at his level', () => {
  for (const pose of POSES) {
    const before = sitting(pose).at(LONG, 1, true).stance;
    const after = noticing(before, 1);
    expect(after.look[2]).toBe(1);
    expect(Math.abs(after.head[0] ?? 9)).toBeLessThanOrEqual(Math.abs(before.head[0] ?? 0));
    expect(after.atR).toEqual(before.atR);
  }
});
