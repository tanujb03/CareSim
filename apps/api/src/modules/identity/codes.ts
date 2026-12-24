import { keyed } from '../../keyed.ts';

/** An email is the same in capital and small letters. Everything that saves or looks up a login uses this. */
export const oneLogin = (login: string): string => (login.includes('@') ? login.toLowerCase() : login);

/** What is saved of a sign-in code from the centre. It fits one login only. */
export const signInCodeHash = (key: string, login: string, code: string): string =>
  keyed(key, 'sign-in code', oneLogin(login), code);
