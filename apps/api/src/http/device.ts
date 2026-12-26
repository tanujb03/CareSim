import type { Request } from 'express';

/** The key of the active device of one attempt, and its number (API 2.3). */
export type Device = { readonly key: string; readonly no: number };

/** Nothing, if either is missing or cannot be right. */
export function deviceOf(req: Request): Device | undefined {
  const [key = '', no = ''] = [req.get('x-device-key'), req.get('x-device-no')];
  return /^[0-9a-f]{64}$/.test(key) && /^[1-9]\d{0,5}$/.test(no) ? { key, no: Number(no) } : undefined;
}
