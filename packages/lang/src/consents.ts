import type { Purpose } from '@caresim/contracts';
import type { Language } from './languages.ts';
import { loadMessages, NOT_TRANSLATED } from './load.ts';

/**
 * The version of each wording. It goes up when the sentence changes, and everybody is then asked again: a person
 * agreed to the words they saw, and to no others. A test fails if a sentence changes and its version does not.
 */
export const CONSENT_WORDING = {
  voice: 2,
  movement_camera: 1,
  presence_check: 1,
  start_photo: 1,
  share_strengths: 1,
} as const satisfies Record<Purpose, number>;

export const PURPOSES = Object.keys(CONSENT_WORDING) as Purpose[];

/** Only Tanuj sets this: he read all five on Day 1. While it is false, every wording ends with "Draft, not legal advice." */
const APPROVED: boolean = true;

/** What a person is shown, and the language they really read: English, where the words are not there yet. */
export async function consentWords(purpose: Purpose, language: Language) {
  const { consent } = await loadMessages(language);
  const { text, stops } = consent[purpose];
  return {
    text: APPROVED ? text : `${text} ${consent.draft}`,
    stops,
    readIn: text.startsWith(NOT_TRANSLATED) ? ('en' as const) : language,
  };
}
