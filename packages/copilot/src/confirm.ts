import type { RouteId } from '@caresim/contracts';
import { type FoundControl, findControl } from './list.ts';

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

/** What stands in the open places of an address, joined by dots: "7" for /people/:id in /people/7. Nothing: another address. */
function itemIn(path: string, address: string): string | undefined {
  const [given, wanted] = [path.split('/'), address.split('/')];
  const open = (part: string) => part.startsWith(':');
  // Letters, digits and "-" only: a dot could shift one part into the next, and a "?" could say something else.
  const fits = wanted.every((part, i) => (open(part) ? /^[\w-]+$/.test(given[i] ?? '') : part === given[i]));
  if (!fits || given.length !== wanted.length) return undefined;
  return given.filter((_, i) => open(wanted[i] ?? '')).join('.');
}

/** Whether the control that was pressed may confirm this call: the same route, and the same item where the address has one. */
function pressed(click: Event, { route, path }: CriticalCall, find: (id: string) => FoundControl | undefined): boolean {
  const { target } = click;
  if (!(target instanceof Element)) return false;
  const place = target.closest<HTMLElement>('[data-control]');
  const { entry, item } = find(place?.dataset.control ?? '') ?? {};
  if (entry?.route !== route || entry.risk !== 'critical' || place?.dataset.risk !== 'critical') return false;
  const about = itemIn(path, entry.path);
  return about === '' || (about !== undefined && about === item);
}

/**
 * The page's side of a critical action (SDD 14.5, API 2.4, INV-10). A code is asked for only by a click that the browser
 * itself marks as real, on the control that names this route and the same item, and once for each click. Enter and Space
 * on a button are such clicks too. Give it the browser's own event: in React, "event.nativeEvent".
 */
export function createConfirm(ask: AskForCode, find: (id: string) => FoundControl | undefined = findControl) {
  return async (click: Event, call: CriticalCall): Promise<string> => {
    const { route, path, body = '' } = call;
    // "isTrusted" of a real Event cannot be changed. Only a click counts: a script can cause a "submit" marked as real.
    const real = isEvent(click) && click.isTrusted && click.type === 'click';
    if (!real || used.has(click) || !pressed(click, { route, path }, find))
      throw new NotAPersonsClick(`"${route}" needs a person's own press on its button`);
    used.add(click);
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
    const bodyHash = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return ask({ route, path, bodyHash });
  };
}
