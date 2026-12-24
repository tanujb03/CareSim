import type { RouteId } from '@caresim/contracts';
import { type NamedControl, namedControl } from './list.ts';

/** A critical call, just as it will be sent: the full address, and the exact text of its contents. */
export interface CriticalCall {
  route: RouteId;
  path: string;
  body?: string | undefined;
}
/** Sends POST /confirmations and gives back the code. */
export type AskForCode = (about: { route: RouteId; path: string; bodyHash: string }) => Promise<string>;

export class NotAPersonsClick extends Error {
  override name = 'NotAPersonsClick';
}

const used = new WeakSet<Event>();

/** The browser answers this only for an event it made. An imitation that looks like one throws. */
function isEvent(click: unknown): click is Event {
  try {
    return click instanceof Event && Array.isArray(Event.prototype.composedPath.call(click));
  } catch {
    return false;
  }
}

/** The control that was pressed, if its press may confirm this route. */
function pressed(click: Event, route: RouteId, named: (id: string) => NamedControl | undefined): boolean {
  const { target } = click;
  if (!(target instanceof Element)) return false;
  const place = target.closest<HTMLElement>('[data-control]');
  const entry = named(place?.dataset.control ?? '');
  return entry?.route === route && entry.risk === 'critical' && place?.dataset.risk === 'critical';
}

/**
 * The page's side of a critical action (SDD 14.5, API 2.4, INV-10). A code is asked for only by a click that the browser
 * itself marks as real, on the control that names this route, and once for each click. Enter and Space on a button are
 * such clicks too. Give it the browser's own event: in React, "event.nativeEvent".
 */
export function createConfirm(ask: AskForCode, named = namedControl) {
  return async (click: Event, { route, path, body = '' }: CriticalCall): Promise<string> => {
    // "isTrusted" of a real Event cannot be changed. Only a click counts: a script can cause a "submit" marked as real.
    const real = isEvent(click) && click.isTrusted && click.type === 'click';
    if (!real || used.has(click) || !pressed(click, route, named))
      throw new NotAPersonsClick(`"${route}" needs a person's own press on its button`);
    used.add(click);
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
    const bodyHash = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return ask({ route, path, bodyHash });
  };
}
