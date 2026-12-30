import type { DeviceKey } from '../api/call.ts';

const PLACE = 'caresim.visit.';

/**
 * The keys of the visits that this tab may go on with (SDD 9.3). Only in session storage: a refresh keeps them, and
 * closing the tab does not. A copied tab gets a copy, so one-tab.ts decides which of the two may act.
 */
export const deviceKeys = {
  of(visit: string): DeviceKey | undefined {
    const [, no, key] = /^(\d+)\.(\w+)$/.exec(sessionStorage.getItem(PLACE + visit) ?? '') ?? [];
    return key === undefined ? undefined : { key, no: Number(no) };
  },
  /** What starting or moving a visit gave. */
  keep(visit: string, { deviceKey, deviceNo }: { deviceKey: string; deviceNo: number }): void {
    sessionStorage.setItem(PLACE + visit, `${deviceNo}.${deviceKey}`);
  },
  forget(visit: string): void {
    sessionStorage.removeItem(PLACE + visit);
  },
  /** Somebody signs out: nothing of theirs stays behind. */
  forgetAll(): void {
    for (const name of Object.keys(sessionStorage)) if (name.startsWith(PLACE)) sessionStorage.removeItem(name);
  },
};
