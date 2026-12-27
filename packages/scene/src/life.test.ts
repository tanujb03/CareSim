import { expect, test } from 'vitest';
import { calendar, curtain, type HappeningKind, happening, KINDS } from './life.ts';

const HOUR = 3_600_000;
const all = (kind: HappeningKind) =>
  Array.from({ length: Math.floor(HOUR / KINDS[kind].stretch) }, (_, n) => happening(kind, n)).filter(
    (h) => h !== undefined,
  );

test('nothing the room does comes back in a rhythm somebody could notice', () => {
  for (const kind of Object.keys(KINDS) as HappeningKind[]) {
    const waits = all(kind).map((h, i, list) => h.at - (list[i - 1]?.at ?? 0));
    const mean = waits.reduce((a, b) => a + b, 0) / waits.length;
    const spread = Math.sqrt(waits.reduce((a, b) => a + (b - mean) ** 2, 0) / waits.length);
    expect(spread / mean, kind).toBeGreaterThan(0.35);
    // Never four waits in a row that are nearly the same.
    for (let i = 3; i < waits.length; i++) {
      const four = waits.slice(i - 3, i + 1);
      expect(Math.max(...four) - Math.min(...four), `${kind}, ${i}`).toBeGreaterThan(mean * 0.05);
    }
  }
});

test('birds, clock and street come and go, with quiet between them more than half of the time', () => {
  const sounds = (['birds', 'clock', 'street'] as const).flatMap(all);
  let quiet = 0;
  for (let ms = 60_000; ms < HOUR; ms += 100) if (!sounds.some((h) => ms >= h.at && ms < h.at + h.lasts)) quiet++;
  const part = quiet / ((HOUR - 60_000) / 100);
  expect(part).toBeGreaterThan(0.5);
  expect(part).toBeLessThan(0.8);
  for (const kind of ['birds', 'clock', 'street'] as const) expect(all(kind).length, kind).toBeGreaterThan(50);
});

test('curtain and calendar move softly, and the curtain hangs still in between', () => {
  let still = 0;
  for (let ms = 0; ms < HOUR / 6; ms += 83) {
    expect(Math.abs(curtain(ms + 83) - curtain(ms))).toBeLessThan(0.12);
    expect(Math.abs(calendar(ms + 83) - calendar(ms))).toBeLessThan(0.12);
    expect(calendar(ms)).toBeGreaterThanOrEqual(0);
    expect(calendar(ms)).toBeLessThanOrEqual(1);
    if (curtain(ms) === 0) still++;
  }
  expect(still / (HOUR / 6 / 83)).toBeGreaterThan(0.4);
});
