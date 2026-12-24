let fixed: Date | undefined;

/** The only clock in the API. Everything asks here, so a test can move time (INV-21). */
export const now = (): Date => new Date(fixed ?? Date.now());

/** For tests only. Without a time, the real clock is back. */
export function setNow(time?: Date): void {
  fixed = time;
}
