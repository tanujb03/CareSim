const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type Window = {
  readonly max: number;
  readonly seconds: number;
  /** Who is counted. "caller" is the person, or the address before signing in. */
  readonly per: 'caller' | 'login' | 'address';
  /** Counts only tries that were wrong, so a class behind one Wi-Fi is not blocked (SDD 17.1). */
  readonly wrongOnly?: true;
};

/**
 * API section 8. The locks of SDD 17.1 come on top of "signin". The daily total of "demo" is a
 * setting, DEMO_DAILY_LIMIT (SDD 22), so it is not here.
 */
export const RATE_LIMITS = {
  read: [{ max: 300, seconds: MINUTE, per: 'caller' }],
  write: [{ max: 60, seconds: MINUTE, per: 'caller' }],
  signin: [
    { max: 10, seconds: MINUTE, per: 'login' },
    { max: 60, seconds: 10 * MINUTE, per: 'address', wrongOnly: true },
  ],
  start: [{ max: 20, seconds: HOUR, per: 'caller' }],
  turn: [{ max: 20, seconds: MINUTE, per: 'caller' }],
  heartbeat: [{ max: 10, seconds: MINUTE, per: 'caller' }],
  speech: [{ max: 30, seconds: MINUTE, per: 'caller' }],
  ai: [{ max: 10, seconds: HOUR, per: 'caller' }],
  copilot: [{ max: 40, seconds: MINUTE, per: 'caller' }],
  heavy: [{ max: 10, seconds: MINUTE, per: 'caller' }],
  export: [{ max: 5, seconds: DAY, per: 'caller' }],
  demo: [{ max: 30, seconds: DAY, per: 'address' }],
  none: [],
} as const satisfies Record<string, readonly Window[]>;

export type LimitGroup = keyof typeof RATE_LIMITS;
