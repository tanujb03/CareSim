import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Turns values into a fingerprint that nobody can make or check without the key. `purpose` keeps two uses apart. */
export const keyed = (key: string, purpose: string, ...values: readonly string[]): string =>
  createHmac('sha256', key)
    .update(JSON.stringify([purpose, ...values]))
    .digest('hex');

/** Compares without telling, by the time it takes, how much of it was right. */
export function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

/** 256 bits of chance, as 43 letters that fit in a cookie or a header. */
export const newToken = (): string => randomBytes(32).toString('base64url');
export const isToken = (text: string | undefined): text is string => /^[\w-]{43}$/.test(text ?? '');
