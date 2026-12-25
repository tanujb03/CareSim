/** The languages of the interface. The first is complete, and stands in for the others. */
export const LANGUAGES = ['en', 'hi', 'hi-Latn', 'mr'] as const;
export type Language = (typeof LANGUAGES)[number];
/**
 * Those that are ready: every word is there, and a person has read them (screen Language). Only these can be chosen.
 * Whoever chose another one reads English until it is ready. S5-03 adds the others here, and nowhere else.
 */
export const READY_LANGUAGES: readonly Language[] = ['en'];
/** Each in its own letters, so that everybody finds theirs, whatever the page speaks now. */
export const OWN_NAMES: Readonly<Record<Language, string>> = {
  en: 'English',
  hi: 'हिन्दी',
  'hi-Latn': 'Hinglish',
  mr: 'मराठी',
};
