import type { DeviceKey } from '../api/call.ts';

const PLACE = 'caresim.visit.';
const WORDS = '.words';
const BACK = '.back';

/** What was said and is not saved yet: with the ID of its turn, so that it is never saved twice. */
export type Unsaved = {
  readonly turnId: string;
  readonly n: number;
  readonly text: string;
  /** It was never sent: a movement before it was still on its way. Then only its place in the visit may change. */
  readonly isNew?: boolean;
  /** It cannot be said any more as this turn: the words belong to the person again. */
  readonly isBack?: boolean;
};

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
  /** "Message kept on the device" (SDD 19). It stands beside the key, so that whatever clears one clears both (INV-07). */
  unsavedOf(visit: string): Unsaved | undefined {
    const kept = sessionStorage.getItem(PLACE + visit + WORDS);
    return kept === null ? undefined : (JSON.parse(kept) as Unsaved);
  },
  keepUnsaved(visit: string, unsaved: Unsaved): void {
    sessionStorage.setItem(PLACE + visit + WORDS, JSON.stringify(unsaved));
  },
  /** It is saved, or nobody wants it any more. */
  dropUnsaved(visit: string): void {
    sessionStorage.removeItem(PLACE + visit + WORDS);
  },
  /** Where a visit that only tries a version leads back to: the page on which somebody has to decide about it. */
  keepWayBack(visit: string, page: string): void {
    sessionStorage.setItem(PLACE + visit + BACK, page);
  },
  wayBackOf: (visit: string): string | undefined => sessionStorage.getItem(PLACE + visit + BACK) ?? undefined,
  forget(visit: string): void {
    sessionStorage.removeItem(PLACE + visit);
    deviceKeys.dropUnsaved(visit);
  },
  /** Somebody signs out: nothing of theirs stays behind. */
  forgetAll(): void {
    for (const name of Object.keys(sessionStorage)) if (name.startsWith(PLACE)) sessionStorage.removeItem(name);
  },
};
