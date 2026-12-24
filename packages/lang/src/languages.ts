/** The languages of the interface. The first is complete, and stands in for the others. */
export const LANGUAGES = ['en', 'hi', 'hi-Latn', 'mr'] as const;
export type Language = (typeof LANGUAGES)[number];
/** Each in its own letters, so that everybody finds theirs, whatever the page speaks now. */
export const OWN_NAMES: Readonly<Record<Language, string>> = {
  en: 'English',
  hi: 'हिन्दी',
  'hi-Latn': 'Hinglish',
  mr: 'मराठी',
};
