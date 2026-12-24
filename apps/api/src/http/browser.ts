import type { Request, Response } from 'express';
import { isToken, newToken } from '../keyed.ts';

const SESSION = 'cs_session';
const DEVICE = 'cs_device';
/** The longest that browsers keep a cookie. */
const DEVICE_DAYS = 400;
const OPTIONS = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const;

function cookieOf(req: Request, name: string): string | undefined {
  const pairs = (req.get('cookie') ?? '').split(';').map((pair) => pair.trim());
  const value = pairs.find((pair) => pair.startsWith(`${name}=`))?.slice(name.length + 1);
  return isToken(value) ? value : undefined;
}

export const sessionTokenOf = (req: Request) => cookieOf(req, SESSION);
export const deviceOf = (req: Request) => cookieOf(req, DEVICE);

// The order matters: Edge and Opera also say Chrome, and Chrome also says Safari.
const PROGRAMS = [
  ['Edg', 'Edge'],
  ['OPR/', 'Opera'],
  ['SamsungBrowser', 'Samsung Internet'],
  ['Firefox', 'Firefox'],
  ['FxiOS', 'Firefox'],
  ['Chrome', 'Chrome'],
  ['CriOS', 'Chrome'],
  ['Safari', 'Safari'],
] as const;
const MACHINES = [
  ['Android', 'Android'],
  ['iPhone', 'iPhone'],
  ['iPad', 'iPad'],
  ['Windows', 'Windows'],
  ['Mac OS', 'Mac'],
  ['CrOS', 'Chromebook'],
  ['Linux', 'Linux'],
] as const;

/** "Chrome, Android": enough to recognise one's own phone. Only names from the lists above, never the header itself. */
export function deviceName(userAgent = ''): string {
  const find = (list: typeof PROGRAMS | typeof MACHINES) => list.find(([mark]) => userAgent.includes(mark))?.[1];
  return [find(PROGRAMS), find(MACHINES)].filter(Boolean).join(', ') || '?';
}

/** The browser a call came from, for signing in and out. */
export type Browser = {
  readonly name: string;
  /** The session it came with, whether that still runs or not. */
  readonly sessionToken: string | undefined;
  /** Its own random value, in the cookie cs_device. A new browser gets one now (API 2.1). */
  recognise(): string;
  keepSession(token: string, until: Date): void;
  dropSession(): void;
};

export function browserOf(req: Request, res: Response): Browser {
  let device = deviceOf(req);
  return {
    name: deviceName(req.get('user-agent')),
    sessionToken: sessionTokenOf(req),
    recognise() {
      device ??= newToken();
      res.cookie(DEVICE, device, { ...OPTIONS, maxAge: DEVICE_DAYS * 86_400_000 });
      return device;
    },
    keepSession: (token, until) => void res.cookie(SESSION, token, { ...OPTIONS, expires: until }),
    dropSession: () => void res.clearCookie(SESSION, OPTIONS),
  };
}
