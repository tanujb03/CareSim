import { expect, test } from 'vitest';
import { aheadOf } from './ahead.ts';
import type { VersionDoc } from './data/collections.ts';
import { BATH } from './test/practice.ts';

const [FIRST = '', SECOND = ''] = BATH.criteria.filter(({ kind }) => kind === 'centre').map(({ id }) => id);
const practise = (goalWording: Record<string, object>, language: string) =>
  aheadOf({ content: BATH, goalWording } as unknown as VersionDoc, language).practise;

test('INV-01 a goal that names what he hides is left out, in the language of the visit and where only English is there', () => {
  const kind = { en: 'Greets him', hi: 'नमस्ते कहना' };
  for (const [language, told, others] of [
    ['en', { en: 'Asks why he is afraid of falling' }, 'Greets him'],
    ['hi', { en: 'Asks about it', hi: 'पूछना कि वे क्यों गिरे' }, 'नमस्ते कहना'],
    // No Hindi words for this goal: it is shown in English, in a visit in Hindi.
    ['hi', { en: 'Asks why he is afraid of falling' }, 'नमस्ते कहना'],
  ] as const) {
    expect(practise({ [FIRST]: told, [SECOND]: kind }, language)).toEqual([others]);
    expect(practise({ [FIRST]: { en: 'Asks why' }, [SECOND]: kind }, language)).toEqual(['Asks why', others]);
  }
});
