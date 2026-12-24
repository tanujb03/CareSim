import { createHash } from 'node:crypto';
import { Purpose } from '@caresim/contracts';
import { expect, test } from 'vitest';
import { CONSENT_WORDING, consentWords, LANGUAGES, loadMessages, PURPOSES } from './index.ts';

const fingerprint = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);

/** Every version that anybody was ever asked with. Add a line for a new version; never change one. */
const ASKED_WITH: Record<string, string> = {
  'voice 1': 'f73e8d063262',
  'movement_camera 1': '6c99c5af9a1c',
  'presence_check 1': '785820b3cc51',
  'start_photo 1': '434a9bd2fdd7',
  'share_strengths 1': '4a6b152669b4',
};

test('a sentence that changes gets a new version, so that everybody is asked again', async () => {
  const { consent } = await loadMessages('en');
  for (const purpose of PURPOSES) {
    const { text, stops } = consent[purpose];
    const name = `${purpose} ${CONSENT_WORDING[purpose]}`;
    expect(fingerprint(`${text}\n${stops}`), name).toBe(ASKED_WITH[name]);
  }
});

test('every purpose has its own words, and says that they are a draft', async () => {
  expect(PURPOSES).toEqual(Purpose.options);
  for (const language of LANGUAGES) {
    const words = await Promise.all(PURPOSES.map((purpose) => consentWords(purpose, language)));
    expect(new Set(words.map(({ text }) => text)).size).toBe(PURPOSES.length);
    // Until Tanuj approves them. Then this line goes, together with the mark.
    for (const { text } of words) expect(text).toMatch(/Draft, not legal advice\.$/);
    // Nobody is recorded as having read a language that is not there.
    expect(new Set(words.map(({ readIn }) => readIn))).toEqual(new Set(['en']));
  }
});
