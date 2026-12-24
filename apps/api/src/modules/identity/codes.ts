import { randomInt } from 'node:crypto';
import { keyed } from '../../keyed.ts';

// Without 0, O, 1 and I, which look alike on a printed card.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LENGTH = 6;
/** Shown once, and never saved. */
export const newSignInCode = (): string =>
  Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join('');

export const isEmail = (login: string): boolean => login.includes('@');

/** An email is the same in capital and small letters. Everything that saves or looks up a login uses this. */
export const oneLogin = (login: string): string => (isEmail(login) ? login.toLowerCase() : login);

/** What is saved of a sign-in code from the centre. It fits one login only. */
export const signInCodeHash = (key: string, login: string, code: string): string =>
  keyed(key, 'sign-in code', oneLogin(login), code);
