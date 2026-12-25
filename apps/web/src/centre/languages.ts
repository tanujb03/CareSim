'use client';
import { useTranslations } from 'use-intl';

/** The languages that a centre may practise in, as the screen CentreSettings offers them. */
export const OFFERED = {
  en: 'english',
  hi: 'hindi',
  'hi-Latn': 'hinglish',
  mr: 'marathi',
  gu: 'gujarati',
} as const;

export function useLanguageName(): (code: string) => string {
  const t = useTranslations('settings');
  return (code) => {
    const word = Object.entries(OFFERED).find(([known]) => known === code)?.[1];
    return word ? t(word) : code;
  };
}
