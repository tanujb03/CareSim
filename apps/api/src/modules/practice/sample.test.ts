import { afterAll, expect, test, vi } from 'vitest';
import type { AttemptDoc } from '../../data/collections.ts';
import { reviewTools } from '../../test/review.ts';

const drawn = vi.hoisted(() => ({ is: undefined as boolean | undefined }));
vi.mock('./sample.ts', async (original) => {
  const { isDrawn } = await original<typeof import('./sample.ts')>();
  return { isDrawn: () => drawn.is ?? isDrawn() };
});
const { isDrawn } = await import('./sample.ts');
const { raw, centre, close } = await reviewTools();
afterAll(close);

test('about one visit in ten has to be scored first', () => {
  const found = Array.from({ length: 20_000 }, isDrawn).filter(Boolean).length;
  // Six times the usual spread: by chance alone it fails once in many millions of runs.
  expect(found).toBeGreaterThan(1740);
  expect(found).toBeLessThan(2260);
});

test('INV-12 it is drawn when the visit starts, kept with it, and not told to the trainee', async () => {
  const one = await centre();
  const start = async (kind: 'assigned' | 'free' | 'preview') => {
    const about = {
      assigned: { assignmentId: one.assignment._id },
      free: { scenarioId: one.version.scenarioId },
      preview: { versionId: one.version._id },
    }[kind];
    const id = crypto.randomUUID().replace(/^(.{14})./, '$17');
    const by = kind === 'preview' ? one.trainer : one.trainee;
    const answer = await one.ask('POST', '/attempts', by, { id, kind, language: 'en', ...about });
    expect(answer.status, JSON.stringify(answer.body)).toBe(201);
    expect(JSON.stringify(answer.body)).not.toMatch(/scores/i);
    return (await raw<AttemptDoc>('attempts').findOne({ _id: id }))?.scoresFirst;
  };
  drawn.is = true;
  expect([await start('assigned'), await start('free'), await start('preview')]).toEqual([
    'waiting',
    'waiting',
    undefined,
  ]);
});
