/** India is 5 hours 30 minutes ahead of UTC all year. */
const AHEAD = 5.5 * 3_600_000;

/** The day it is in India at this moment, such as "2026-12-24" (API 1). The one place where a moment becomes a day. */
export const dayInIndia = (moment: Date): string => new Date(moment.getTime() + AHEAD).toISOString().slice(0, 10);
