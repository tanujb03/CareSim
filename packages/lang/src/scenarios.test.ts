import { describe, expect, test } from 'vitest';
import { introduceScenario, LANGUAGES } from './index.ts';

const LABEL = 'Demonstration content, not clinically reviewed';
const content = { text: { en: { title: 'Test title', briefing: 'Test briefing' }, mr: { title: 'चाचणी' } } };

describe('INV-20 an unreviewed scenario cannot be shown without the label', () => {
  test.each(LANGUAGES)('INV-20 the label comes with its words, for a reader of "%s"', async (language) => {
    const shown = await introduceScenario({ clinicallyReviewed: false, content }, 'en', language);
    expect(shown).toMatchObject({ title: 'Test title', briefing: 'Test briefing' });
    // Where the interface has no translation yet, the English words stand there, with their mark.
    expect(shown.label?.replace('[EN] ', '')).toBe(LABEL);
  });
  test('INV-20 a scenario of which nothing is known counts as unreviewed', async () => {
    expect((await introduceScenario({ content }, 'en', 'en')).label).toBe(LABEL);
    // What comes from outside may be anything. Only a real "true" takes the label away.
    const odd = { clinicallyReviewed: 'yes' as unknown as boolean, content };
    expect((await introduceScenario(odd, 'en', 'en')).label).toBe(LABEL);
  });
  test('a reviewed one has none', async () => {
    expect(await introduceScenario({ clinicallyReviewed: true, content }, 'en', 'en')).not.toHaveProperty('label');
  });
});

test('the words are in the language of the visit, and in English where that one has none', async () => {
  expect(await introduceScenario({ content }, 'mr', 'en')).toMatchObject({ title: 'चाचणी', briefing: 'Test briefing' });
  await expect(introduceScenario({ content: { text: {} } }, 'en', 'en')).rejects.toThrow('title');
});
