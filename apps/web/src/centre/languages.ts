'use client';
import { useTranslations } from 'use-intl';

/** The languages that a centre may practise in, as the screen CentreSettings draws them. */
const OFFERED = {
  en: 'english',
  hi: 'hindi',
  'hi-Latn': 'hinglish',
  mr: 'marathi',
  gu: 'gujarati',
} as const;

/** Each is offered only after a basic test (product spec, part G). This one has not had it. */
const NOT_TESTED = 'gu';
/** What a centre can choose from. What it has chosen already, it still sees. */
export const offeredTo = (chosen: readonly string[]): string[] =>
  Object.keys(OFFERED).filter((code) => code !== NOT_TESTED || chosen.includes(code));

export function useLanguageName(): (code: string) => string {
  const t = useTranslations('settings');
  return (code) => {
    const word = Object.entries(OFFERED).find(([known]) => known === code)?.[1];
    return word ? t(word) : code;
  };
}
