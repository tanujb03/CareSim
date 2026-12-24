export * from './consents.ts';
export * from './errors.ts';
export * from './notifications.ts';

import { type Draft, en, type Messages } from './messages/en.ts';

export type { Messages } from './messages/en.ts';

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

/** Put before English words shown because the language has none yet, so that a gap is seen and not mistaken. */
export const NOT_TRANSLATED = '[EN] ';

/** A pack without gaps: where a word is missing, the English one with its mark. */
export function fillGaps(english: Messages, draft: Draft): Messages {
  // The two have the same shape, which their types say but a walk over keys cannot.
  const walk = (full: object, part: object): object =>
    Object.fromEntries(
      Object.entries(full).map(([key, words]) => {
        const own: unknown = Reflect.get(part, key);
        if (typeof words === 'string') return [key, typeof own === 'string' ? own : NOT_TRANSLATED + words];
        return [key, walk(words, typeof own === 'object' && own !== null ? own : {})];
      }),
    );
  return walk(english, draft) as Messages;
}

/** Loads one language only, so a phone never downloads the others. */
export async function loadMessages(language: Language): Promise<Messages> {
  if (language === 'hi') return fillGaps(en, (await import('./messages/hi.ts')).hi);
  if (language === 'hi-Latn') return fillGaps(en, (await import('./messages/hi-Latn.ts')).hiLatn);
  if (language === 'mr') return fillGaps(en, (await import('./messages/mr.ts')).mr);
  return en;
}
