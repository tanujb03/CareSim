import type { ROUTES, RouteId } from '@caresim/contracts';
import type { Control } from '@caresim/ui';

// Every control of the app, by name (SDD 14.2). "describe" is for the Copilot, in one sentence; people see the label.
// Only the types of the route list are used here, so that a page does not load all of it.

type Of<K extends RouteId> = (typeof ROUTES)[K];
/** The risk comes from the route: a critical route makes a critical control, and nothing else does (INV-10). */
type RiskOf<K extends RouteId> = Of<K>['critical'] extends true ? 'critical' : 'safe' | 'change';
/** Where the Copilot may never use the route, it may not see the control either. */
type ClosedOf<K extends RouteId> = Of<K>['copilot'] extends 'never' ? { closed: true } : { closed?: true };

/** A critical control says the address of its route, so that confirm.ts can compare what is pressed with what is sent. */
type PathOf<K extends RouteId> = Of<K>['critical'] extends true ? { path: Of<K>['path'] } : { path?: undefined };

type WithRoute = {
  [K in RouteId]: { readonly route: K; readonly risk: RiskOf<K>; readonly describe: string } & Readonly<
    ClosedOf<K> & PathOf<K>
  >;
}[RouteId];
type WithoutRoute = {
  readonly route?: undefined;
  readonly path?: undefined;
  readonly risk: 'safe' | 'change';
  readonly describe: string;
  /** On pages marked "never" for the Copilot, such as signing in. */
  readonly closed?: true;
};
export type NamedControl = WithRoute | WithoutRoute;

export const CONTROLS = {
  'signIn.id': { risk: 'safe', closed: true, describe: 'The ID or email of the person who signs in.' },
  'signIn.secret': { risk: 'safe', closed: true, describe: 'The PIN or password of the person who signs in.' },
  'signIn.open': { route: 'auth.signIn', risk: 'safe', closed: true, describe: 'Signs in.' },
  'signIn.firstTime': { risk: 'safe', closed: true, describe: 'Opens the page for a first sign-in with a code.' },
  'signIn.forgot': { risk: 'safe', closed: true, describe: 'Says what to do about a forgotten PIN.' },
  'signIn.shared': { risk: 'safe', closed: true, describe: 'Says that other people use this phone too.' },

  'activate.back': { risk: 'safe', closed: true, describe: 'Goes back to signing in.' },
  'activate.id': { risk: 'safe', closed: true, describe: 'The ID or email on the card from the centre.' },
  'activate.shared': { risk: 'safe', closed: true, describe: 'Says that other people use this phone too.' },
  'activate.code': { risk: 'safe', closed: true, describe: 'The sign-in code from the centre.' },
  'activate.secret': { risk: 'safe', closed: true, describe: 'The new PIN or password.' },
  'activate.adult': { risk: 'safe', closed: true, describe: 'Says that the person is 18 or older.' },
  'activate.save': { route: 'auth.activate', risk: 'safe', closed: true, describe: 'Saves the secret and signs in.' },

  'welcome.language': { route: 'me.update', risk: 'change', describe: 'Changes the language of the whole app.' },
  'welcome.continue': { risk: 'safe', describe: 'Goes on to what CareSim keeps.' },
  'privacy.understood': { risk: 'safe', describe: 'Goes on to the visits.' },

  'visits.practise': { risk: 'safe', describe: 'Opens free practice.' },

  'visits.messages': { risk: 'safe', describe: 'Goes to the messages.' },

  'messages.back': { risk: 'safe', describe: 'Goes back to the first page.' },
  'messages.readAll': { route: 'notifications.read', risk: 'change', describe: 'Marks every message as read.' },
  'messages.open': { route: 'notifications.read', risk: 'safe', describe: 'Opens what a message is about.' },

  'me.openLanguage': { risk: 'safe', describe: 'Shows the languages to choose from.' },
  'me.language': { route: 'me.update', risk: 'change', describe: 'Changes the language of the whole app.' },
  'me.openTheme': { risk: 'safe', describe: 'Shows the choice between day and evening.' },
  'me.theme': { route: 'me.update', risk: 'change', describe: 'Chooses day, evening, or the same as the phone.' },
  'me.sound': { route: 'me.update', risk: 'change', describe: 'Turns sounds on or off.' },
  'me.motion': { route: 'me.update', risk: 'change', describe: 'Turns movement down.' },
  'me.openRoom': { risk: 'safe', describe: 'Shows how detailed the room can be.' },
  'me.room': { route: 'me.update', risk: 'change', describe: 'Chooses how detailed the room is drawn.' },
  'me.centre': { route: 'me.switch', risk: 'change', describe: 'Switches to another centre of this person.' },
  'me.security': { risk: 'safe', describe: 'Opens the page for the PIN and the devices.' },
  'me.autoSend': { route: 'me.update', risk: 'change', describe: 'Sends spoken words without asking first.' },
  'me.signOut': { route: 'auth.signOut', risk: 'safe', closed: true, describe: 'Signs out on this device.' },

  'security.back': { risk: 'safe', closed: true, describe: 'Goes back to Me.' },
  'security.current': { risk: 'safe', closed: true, describe: 'The PIN or password of now.' },
  'security.next': { risk: 'safe', closed: true, describe: 'The new PIN or password.' },
  'security.change': { route: 'me.changeSecret', risk: 'safe', closed: true, describe: 'Changes the PIN or password.' },
  'security.endDevice': { route: 'me.endSession', risk: 'safe', closed: true, describe: 'Signs out another device.' },

  'nav.visits': { risk: 'safe', describe: 'Goes to the visits.' },
  'nav.messages': { risk: 'safe', describe: 'Goes to the messages.' },
  'nav.me': { risk: 'safe', describe: 'Goes to the settings, PIN and devices of this person.' },

  'trouble.tryAgain': { risk: 'safe', describe: 'Tries again to load this page.' },
  'trouble.home': { risk: 'safe', describe: 'Goes back to the first page.' },
} as const satisfies Record<string, NamedControl>;

export type ControlName = keyof typeof CONTROLS;

/**
 * What a component needs to register it. An item of a list adds what makes it its own: control('messages.open', id).
 * For a critical route it is what stands in the address, in that order: "id", or "id.n" for a version of a scenario.
 */
export function control(name: ControlName, item?: string): Control {
  const { risk, describe } = CONTROLS[name];
  return { id: item === undefined ? name : `${name}.${item}`, risk, describe };
}

/** An entry of the list, and which item it was, if the control on the page named one. */
export type FoundControl = { readonly entry: NamedControl; readonly item: string | undefined };

/** Finds a control on the page. An item, such as "messages.open.7", has the entry of its list. */
export function findControl(
  id: string,
  known: Readonly<Record<string, NamedControl>> = CONTROLS,
): FoundControl | undefined {
  for (let name = id; name; name = name.slice(0, Math.max(0, name.lastIndexOf('.')))) {
    const entry = Object.hasOwn(known, name) ? known[name] : undefined;
    if (entry) return { entry, item: name === id ? undefined : id.slice(name.length + 1) };
  }
  return undefined;
}
export const namedControl = (id: string): NamedControl | undefined => findControl(id)?.entry;
