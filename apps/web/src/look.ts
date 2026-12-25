import { type Language, READY_LANGUAGES } from '@caresim/lang';

/** What the first picture of a page needs to know before anybody is asked: no flash of another language or light. */
export type Look = { language: Language; theme: 'day' | 'evening' };

export const LOOK = 'cs_look';
const YEAR = 365 * 86_400;

export function readLook(value: string | undefined): Look {
  const [language, theme] = value?.split('.') ?? [];
  return {
    language: READY_LANGUAGES.find((one) => one === language) ?? 'en',
    theme: theme === 'evening' ? 'evening' : 'day',
  };
}

/** Kept on one's own phone only. A shared one remembers nothing of anybody. */
export const lookCookie = (look: Look | undefined): string =>
  `${LOOK}=${look ? `${look.language}.${look.theme}` : ''}; Path=/; SameSite=Lax; Secure; Max-Age=${look ? YEAR : 0}`;
