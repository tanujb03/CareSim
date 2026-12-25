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

  'people.invite': { risk: 'safe', describe: 'Opens the page to invite people.' },
  'people.search': { route: 'people.list', risk: 'safe', describe: 'Finds people by name, ID or email.' },
  'people.view': { route: 'people.list', risk: 'safe', describe: 'Shows everyone, trainees, staff or those invited.' },
  'people.row': { risk: 'safe', describe: 'One person. Opens what can be done with them.' },
  'people.more': { risk: 'safe', describe: 'Opens what can be done with this person.' },
  'people.showMore': { route: 'people.list', risk: 'safe', describe: 'Shows more people below.' },
  'people.openRoles': { risk: 'safe', describe: 'Asks what this person should do here.' },
  'people.role': { risk: 'safe', describe: 'Ticks one thing this person does here. Nothing is saved yet.' },
  'people.setRoles': {
    route: 'people.setRoles',
    path: '/api/v1/people/:id/roles',
    risk: 'critical',
    describe: 'Changes what this person does here.',
  },
  'people.keepRoles': { risk: 'safe', describe: 'Leaves what this person does as it is.' },
  'people.newCode': {
    route: 'people.resetSecret',
    risk: 'safe',
    closed: true,
    describe: 'Makes a new sign-in code and signs them out.',
  },
  'people.openRemove': { risk: 'safe', describe: 'Asks whether to remove this person.' },
  'people.heir': { risk: 'safe', describe: 'Chooses who takes over their batches. Nothing is saved yet.' },
  'people.remove': {
    route: 'people.remove',
    path: '/api/v1/people/:id/remove',
    risk: 'critical',
    describe: 'Removes this person from the centre.',
  },
  'people.keep': { risk: 'safe', describe: 'Closes the question. Nobody is removed.' },
  'people.settle': { risk: 'safe', describe: 'Chooses between what two managers saved. Nothing is saved yet.' },

  'newCode.copy': { risk: 'safe', closed: true, describe: 'Copies the new sign-in code.' },
  'newCode.given': { risk: 'safe', closed: true, describe: 'Closes the new sign-in code.' },

  'invite.back': { risk: 'safe', describe: 'Goes back to People.' },
  'invite.kind': { risk: 'safe', describe: 'What the invited people will be.' },
  'invite.batch': { risk: 'safe', describe: 'The batch they will belong to.' },
  'invite.names': { risk: 'safe', describe: 'The names or email addresses, one on each line.' },
  'invite.send': {
    route: 'people.invite',
    path: '/api/v1/people',
    risk: 'critical',
    describe: 'Invites everybody on the list.',
  },
  'invite.toBatches': { risk: 'safe', describe: 'Goes to the batches, to make one first.' },

  'cards.print': { risk: 'safe', closed: true, describe: 'Prints the sign-in cards.' },
  'cards.done': { risk: 'safe', closed: true, describe: 'Leaves the sign-in cards.' },
  'cards.leave': { risk: 'safe', closed: true, describe: 'Leaves without printing.' },
  'cards.stay': { risk: 'safe', closed: true, describe: 'Stays with the sign-in cards.' },
  'cards.toPeople': { risk: 'safe', closed: true, describe: 'Goes to People.' },

  'batches.row': { risk: 'safe', describe: 'One batch. Shows it at the side.' },
  'batches.open': { risk: 'safe', describe: 'Opens the page of this batch.' },
  'batches.new': { risk: 'safe', describe: 'Starts a new batch. Nothing is saved yet.' },
  'batches.name': { route: 'batches.update', risk: 'change', describe: 'The name of the batch.' },
  'batches.course': { route: 'batches.update', risk: 'change', describe: 'The course of the batch.' },
  'batches.trainer': { route: 'batches.update', risk: 'change', describe: 'Ticks one trainer of the batch.' },
  'batches.create': { route: 'batches.create', risk: 'change', describe: 'Saves the new batch.' },
  'batches.save': { route: 'batches.update', risk: 'change', describe: 'Saves the changes of this batch.' },
  'batches.archive': {
    route: 'batches.archive',
    risk: 'change',
    describe: 'Archives this batch. It cannot be brought back.',
  },
  'batches.settle': { risk: 'safe', describe: 'Chooses between what two managers saved. Nothing is saved yet.' },
  'batch.choose': { risk: 'safe', describe: 'Goes to another batch of this person.' },
  'batch.newCode': {
    route: 'people.resetSecret',
    risk: 'safe',
    closed: true,
    describe: 'Makes a new sign-in code and signs them out.',
  },

  'settings.name': { route: 'centre.update', risk: 'change', describe: 'The name of the centre.' },
  'settings.language': { route: 'centre.update', risk: 'change', describe: 'Ticks one language of the centre.' },
  'settings.keep': { route: 'centre.update', risk: 'change', describe: 'For how many months visits are kept.' },
  'settings.tries': { route: 'centre.update', risk: 'change', describe: 'How many tries an independent visit has.' },
  'settings.publish': {
    route: 'centre.update',
    risk: 'change',
    describe: 'Lets trainers publish ordinary scenarios without a reviewer.',
  },
  'settings.save': { route: 'centre.update', risk: 'change', describe: 'Saves the settings of the centre.' },
  'settings.settle': { risk: 'safe', describe: 'Chooses between what two managers saved. Nothing is saved yet.' },

  'activity.who': { route: 'audit.list', risk: 'safe', describe: 'Shows what one person changed.' },
  'activity.from': { route: 'audit.list', risk: 'safe', describe: 'The first day to show.' },
  'activity.to': { route: 'audit.list', risk: 'safe', describe: 'The last day to show.' },
  'activity.row': { risk: 'safe', describe: 'One change. Shows what it was before and after.' },
  'activity.showMore': { route: 'audit.list', risk: 'safe', describe: 'Shows earlier changes below.' },

  'nav.visits': { risk: 'safe', describe: 'Goes to the visits.' },
  'nav.messages': { risk: 'safe', describe: 'Goes to the messages.' },
  'nav.people': { risk: 'safe', describe: 'Goes to the people of the centre.' },
  'nav.batches': { risk: 'safe', describe: 'Goes to the batches.' },
  'nav.activity': { risk: 'safe', describe: 'Goes to what people changed.' },
  'nav.settings': { risk: 'safe', describe: 'Goes to the settings of the centre.' },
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
