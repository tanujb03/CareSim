import type { ROUTES, RouteId } from '@caresim/contracts';
import type { Control } from '@caresim/ui';

// Every control of the app, by name (SDD 14.2). Every page loads this list, so it holds only what a page needs. The
// sentence that tells the Copilot what a control does is in describe.ts.
// A part that few people open has a list of its own, such as studio.ts.
// Only the types of the route list are used here, so that a page does not load all of it.

type Of<K extends RouteId> = (typeof ROUTES)[K];
/** The risk comes from the route: a critical route makes a critical control, and nothing else does (INV-10). */
type RiskOf<K extends RouteId> = Of<K>['critical'] extends true ? 'critical' : 'safe' | 'change';
/** Where the Copilot may never use the route, it may not see the control either. */
type ClosedOf<K extends RouteId> = Of<K>['copilot'] extends 'never' ? { closed: true } : { closed?: true };

/** A critical control says the address of its route, so that confirm.ts can compare what is pressed with what is sent. */
type PathOf<K extends RouteId> = Of<K>['critical'] extends true ? { path: Of<K>['path'] } : { path?: undefined };

/**
 * What somebody may type there, or what it may say, that no answer of the API has as a name of its own: names of people
 * or of what belongs to a centre. "words": a name may stand anywhere in it, also one that is on no other page and that
 * nobody has saved, so the Copilot gets no word of it (SDD 18).
 */
type Holds = { readonly holds?: 'people' | 'groups' | 'words' };

type WithRoute = {
  [K in RouteId]: { readonly route: K; readonly risk: RiskOf<K> } & Readonly<ClosedOf<K> & PathOf<K>> & Holds;
}[RouteId];
type WithoutRoute = Holds & {
  readonly route?: undefined;
  readonly path?: undefined;
  readonly risk: 'safe' | 'change';
  /** On pages marked "never" for the Copilot, such as signing in. */
  readonly closed?: true;
};
export type NamedControl = WithRoute | WithoutRoute;

export const CONTROLS = {
  'signIn.id': { risk: 'safe', closed: true },
  'signIn.secret': { risk: 'safe', closed: true },
  'signIn.open': { route: 'auth.signIn', risk: 'safe', closed: true },
  'signIn.firstTime': { risk: 'safe', closed: true },
  'signIn.forgot': { risk: 'safe', closed: true },
  'signIn.shared': { risk: 'safe', closed: true },

  'landing.words': { risk: 'safe', closed: true, holds: 'words' },
  'landing.say': { route: 'attempts.turn', risk: 'safe', closed: true },
  'landing.reply': { route: 'attempts.turn', risk: 'safe', closed: true },
  'landing.again': { route: 'attempts.start', risk: 'safe', closed: true },
  'landing.call': { risk: 'safe', closed: true },
  'landing.signIn': { risk: 'safe', closed: true },
  'landing.around': { risk: 'safe', closed: true },

  'guest.goIn': { route: 'me.switch', risk: 'safe', closed: true },
  'guest.landing': { risk: 'safe', closed: true },
  'guest.change': { risk: 'safe', closed: true },

  'activate.back': { risk: 'safe', closed: true },
  'activate.id': { risk: 'safe', closed: true },
  'activate.shared': { risk: 'safe', closed: true },
  'activate.code': { risk: 'safe', closed: true },
  'activate.secret': { risk: 'safe', closed: true },
  'activate.adult': { risk: 'safe', closed: true },
  'activate.save': { route: 'auth.activate', risk: 'safe', closed: true },

  'welcome.language': { route: 'me.update', risk: 'change' },
  'welcome.continue': { risk: 'safe' },
  'privacy.understood': { risk: 'safe' },

  'visits.practise': { risk: 'safe' },

  'visits.messages': { risk: 'safe' },
  'visits.goIn': { risk: 'safe' },
  'visits.continue': { risk: 'safe' },
  'visits.again': { risk: 'safe' },

  'practise.language': { route: 'library.list', risk: 'safe' },
  'practise.goIn': { risk: 'safe' },

  'briefing.back': { risk: 'safe' },
  'briefing.change': { risk: 'safe' },
  'briefing.language': { risk: 'safe' },
  'briefing.code': { risk: 'safe', closed: true },
  'briefing.goIn': { route: 'attempts.start', risk: 'safe', closed: true },

  'elsewhere.reason': { risk: 'safe', closed: true },
  'elsewhere.secret': { risk: 'safe', closed: true },
  'elsewhere.move': { route: 'attempts.move', risk: 'safe', closed: true },

  // Nothing of a visit is shown to the Copilot, and on an independent one it is not there at all.
  'practice.leave': { risk: 'safe', closed: true },
  'practice.sound': { route: 'me.update', risk: 'safe', closed: true },
  'practice.comeDown': { route: 'attempts.turn', risk: 'safe', closed: true },
  'practice.standUp': { risk: 'safe', closed: true },
  'practice.type': { risk: 'safe', closed: true },
  'practice.words': { risk: 'safe', closed: true, holds: 'words' },
  'practice.say': { route: 'attempts.turn', risk: 'safe', closed: true },
  'practice.break': { route: 'attempts.pause', risk: 'safe', closed: true },
  'practice.goBack': { route: 'attempts.resume', risk: 'safe', closed: true },
  'practice.stopToday': { risk: 'safe', closed: true },
  'practice.again': { route: 'attempts.turn', risk: 'safe', closed: true },
  'practice.realPerson': { risk: 'safe', closed: true },
  'practice.call': { risk: 'safe', closed: true },
  'practice.home': { risk: 'safe', closed: true },

  'leave.keep': { route: 'attempts.pause', risk: 'safe', closed: true },
  'leave.goBack': { risk: 'safe', closed: true },
  'leave.finish': { route: 'attempts.finish', path: '/api/v1/attempts/:id/finish', risk: 'critical', closed: true },
  'leave.giveUp': { route: 'attempts.abandon', path: '/api/v1/attempts/:id/abandon', risk: 'critical', closed: true },

  'after.rate': { route: 'debrief.selfRate', risk: 'change', closed: true },
  'after.why': { route: 'debrief.selfRate', risk: 'change', closed: true },
  'after.show': { route: 'debrief.selfRate', risk: 'safe', closed: true },
  'after.read': { risk: 'safe', closed: true },
  'after.home': { risk: 'safe', closed: true },
  'after.ready': { risk: 'safe', closed: true },

  'feedback.back': { risk: 'safe', closed: true },
  'feedback.flower': { risk: 'safe', closed: true },
  'feedback.next': { risk: 'safe', closed: true },
  'feedback.compare': { risk: 'safe', closed: true },
  'feedback.disagree': { risk: 'safe', closed: true },
  // The words must be the trainee's own.
  'disagree.why': { route: 'debrief.disagree', risk: 'change', closed: true },
  'disagree.send': { route: 'debrief.disagree', risk: 'safe', closed: true },
  'disagree.keep': { risk: 'safe', closed: true },
  'path.back': { risk: 'safe', closed: true },

  'messages.back': { risk: 'safe' },
  'messages.readAll': { route: 'notifications.read', risk: 'change' },
  'messages.open': { route: 'notifications.read', risk: 'safe', holds: 'words' },

  'me.openLanguage': { risk: 'safe' },
  'me.language': { route: 'me.update', risk: 'change' },
  'me.openTheme': { risk: 'safe' },
  'me.theme': { route: 'me.update', risk: 'change' },
  'me.sound': { route: 'me.update', risk: 'change' },
  'me.motion': { route: 'me.update', risk: 'change' },
  'me.openRoom': { risk: 'safe' },
  'me.room': { route: 'me.update', risk: 'change' },
  'me.centre': { route: 'me.switch', risk: 'change' },
  'me.security': { risk: 'safe' },
  'me.autoSend': { route: 'me.update', risk: 'change' },
  'me.signOut': { route: 'auth.signOut', risk: 'safe', closed: true },

  'security.back': { risk: 'safe', closed: true },
  'security.current': { risk: 'safe', closed: true },
  'security.next': { risk: 'safe', closed: true },
  'security.change': { route: 'me.changeSecret', risk: 'safe', closed: true },
  'security.endDevice': { route: 'me.endSession', risk: 'safe', closed: true },

  'people.invite': { risk: 'safe' },
  'people.search': { route: 'people.list', risk: 'safe', holds: 'people' },
  'people.view': { route: 'people.list', risk: 'safe' },
  'people.row': { risk: 'safe' },
  'people.more': { risk: 'safe' },
  'people.showMore': { route: 'people.list', risk: 'safe' },
  // AI services get no names (SDD 18), so correcting one is closed to the Copilot.
  'people.openRename': { risk: 'safe', closed: true },
  'people.name': { risk: 'safe', closed: true },
  'people.rename': { route: 'people.rename', risk: 'change', closed: true },
  'people.keepName': { risk: 'safe', closed: true },
  'coverage.settle': { risk: 'safe' },
  'people.settleName': { risk: 'safe', closed: true },
  'people.openRoles': { risk: 'safe' },
  'people.role': { risk: 'safe' },
  'people.setRoles': { route: 'people.setRoles', path: '/api/v1/people/:id/roles', risk: 'critical' },
  'people.keepRoles': { risk: 'safe' },
  'people.openMove': { risk: 'safe' },
  'people.from': { risk: 'safe' },
  'people.to': { risk: 'safe' },
  'people.move': { route: 'batches.update', risk: 'change' },
  'people.leaveBatch': { route: 'batches.update', risk: 'change' },
  'people.keepBatch': { risk: 'safe' },
  'people.newCode': { route: 'people.resetSecret', risk: 'safe', closed: true },
  'people.openRemove': { risk: 'safe' },
  'people.heir': { risk: 'safe' },
  'people.remove': { route: 'people.remove', path: '/api/v1/people/:id/remove', risk: 'critical' },
  'people.keep': { risk: 'safe' },
  'people.settle': { risk: 'safe' },

  'newCode.copy': { risk: 'safe', closed: true },
  'newCode.given': { risk: 'safe', closed: true },

  'invite.back': { risk: 'safe' },
  'invite.kind': { risk: 'safe' },
  'invite.batch': { risk: 'safe' },
  'invite.names': { risk: 'safe', holds: 'people' },
  'invite.send': { route: 'people.invite', path: '/api/v1/people', risk: 'critical' },
  'invite.toBatches': { risk: 'safe' },

  'cards.print': { risk: 'safe', closed: true },
  'cards.done': { risk: 'safe', closed: true },
  'cards.leave': { risk: 'safe', closed: true },
  'cards.stay': { risk: 'safe', closed: true },
  'cards.toPeople': { risk: 'safe', closed: true },

  'assignments.new': { risk: 'safe' },
  'assignments.view': { route: 'assignments.list', risk: 'safe' },
  'assignments.row': { risk: 'safe' },
  'assignments.openOne': { risk: 'safe' },
  'assignments.back': { risk: 'safe' },
  // Nothing in the form is sent before "Open" or "Save as draft".
  'assignment.create.scenario': { risk: 'change' },
  'assignment.create.batch': { risk: 'change' },
  // AI services get no names (design 18).
  'assignment.create.search': { risk: 'safe', closed: true },
  'assignment.create.person': { risk: 'change', closed: true },
  'assignment.create.dueDate': { risk: 'change' },
  // Turning the pages of a calendar chooses nothing.
  'assignment.create.dueDate.calendar.earlier': { risk: 'safe' },
  'assignment.create.dueDate.calendar.later': { risk: 'safe' },
  'assignment.create.kind': { risk: 'change' },
  'assignment.create.language': { risk: 'change' },
  'assignment.create.inputs': { risk: 'change' },
  'assignment.create.tries': { risk: 'change' },
  'assignment.create.camera': { risk: 'change' },
  'assignment.create.inClass': { risk: 'change' },
  'assignment.create.settle': { risk: 'safe', holds: 'words' },
  'assignment.create.open': { route: 'assignments.open', risk: 'change' },
  'assignment.create.saveDraft': { route: 'assignments.create', risk: 'change' },
  'assignment.person': { risk: 'safe', closed: true },
  'assignment.moreTime': { risk: 'safe' },
  'assignment.close': { route: 'assignments.close', risk: 'change' },
  'assignment.reopen': { risk: 'safe' },
  'assignment.giveMore': { risk: 'safe', closed: true },
  'assignment.review': { route: 'review.get', risk: 'safe' },
  'assignment.lastDay': { risk: 'change' },
  'assignment.lastDay.calendar.earlier': { risk: 'safe' },
  'assignment.lastDay.calendar.later': { risk: 'safe' },
  'assignment.tries': { risk: 'change' },
  'assignment.saveMore': { route: 'assignments.update', risk: 'change' },
  'assignment.saveReopen': { route: 'assignments.reopen', risk: 'change' },
  'assignment.askTakeBack': { risk: 'safe', closed: true },
  'assignment.takeBack': { route: 'assignments.update', risk: 'change' },
  'assignment.keep': { risk: 'safe' },

  'batches.row': { risk: 'safe' },
  'batches.open': { risk: 'safe' },
  'batches.new': { risk: 'safe' },
  'batches.name': { route: 'batches.update', risk: 'change', holds: 'groups' },
  'batches.course': { route: 'batches.update', risk: 'change' },
  'batches.trainer': { route: 'batches.update', risk: 'change' },
  'batches.create': { route: 'batches.create', risk: 'change' },
  'batches.save': { route: 'batches.update', risk: 'change' },
  'batches.openArchive': { risk: 'safe' },
  'batches.archive': { route: 'batches.archive', path: '/api/v1/batches/:id/archive', risk: 'critical' },
  'batches.keep': { risk: 'safe' },
  'batches.settle': { risk: 'safe', holds: 'words' },
  'batch.choose': { risk: 'safe' },
  'batch.change': { risk: 'safe' },
  'batch.visits': { risk: 'safe' },
  // The words of a goal may name a hidden fact (INV-01).
  'batch.goal': { risk: 'safe', holds: 'words' },
  'batch.person': { route: 'people.get', risk: 'safe' },
  'batch.visit': { risk: 'safe' },
  'batch.close': { risk: 'safe' },
  'batch.newCode': { route: 'people.resetSecret', risk: 'safe', closed: true },

  'settings.name': { route: 'centre.update', risk: 'change', holds: 'groups' },
  'settings.language': { route: 'centre.update', risk: 'change' },
  'settings.keep': { route: 'centre.update', risk: 'change' },
  'settings.tries': { route: 'centre.update', risk: 'change' },
  'settings.publish': { route: 'centre.update', risk: 'change' },
  'settings.save': { route: 'centre.update', risk: 'change' },
  'settings.settle': { risk: 'safe', holds: 'words' },

  'activity.who': { route: 'audit.list', risk: 'safe' },
  'activity.from': { route: 'audit.list', risk: 'safe' },
  'activity.to': { route: 'audit.list', risk: 'safe' },
  'activity.row': { risk: 'safe' },
  'activity.showMore': { route: 'audit.list', risk: 'safe' },

  'nav.visits': { risk: 'safe' },
  'nav.practise': { risk: 'safe' },
  'nav.messages': { risk: 'safe' },
  'nav.people': { risk: 'safe' },
  'nav.review': { risk: 'safe' },
  'nav.try': { risk: 'safe' },
  'nav.assignments': { risk: 'safe' },
  'nav.batches': { risk: 'safe' },
  'nav.coverage': { risk: 'safe' },
  'nav.activity': { risk: 'safe' },
  'nav.settings': { risk: 'safe' },
  'nav.me': { risk: 'safe' },

  'trouble.tryAgain': { risk: 'safe' },
  'trouble.home': { risk: 'safe' },

  'nav.reviews': { risk: 'safe' },
  'nav.scenarios': { risk: 'safe' },
} as const satisfies Record<string, NamedControl>;

export type ControlName = keyof typeof CONTROLS;

/**
 * What a component needs to register it. An item of a list adds what makes it its own: control('messages.open', id).
 * For a critical route it is what stands in the address, in that order: "id", or "id.n" for a version of a scenario.
 */
export function control(name: ControlName, item?: string): Control {
  return controlOf(name, CONTROLS[name], item);
}
export const controlOf = (name: string, { risk }: NamedControl, item?: string): Control => ({
  id: item === undefined ? name : `${name}.${item}`,
  risk,
});

let known: Readonly<Record<string, NamedControl>> = CONTROLS;
/** A part of the app with many controls of its own brings its list when it loads, such as studio.ts. */
export function addControls(list: Readonly<Record<string, NamedControl>>): void {
  known = { ...known, ...list };
}

/** An entry of the list with its name, and which item it was, if the control on the page named one. */
export type FoundControl = { readonly name: string; readonly entry: NamedControl; readonly item: string | undefined };

/** Finds a control on the page. An item, such as "messages.open.7", has the entry of its list. */
export function findControl(id: string, among = known): FoundControl | undefined {
  for (let name = id; name; name = name.slice(0, Math.max(0, name.lastIndexOf('.')))) {
    const entry = Object.hasOwn(among, name) ? among[name] : undefined;
    if (entry) return { name, entry, item: name === id ? undefined : id.slice(name.length + 1) };
  }
  return undefined;
}
export const namedControl = (id: string): NamedControl | undefined => findControl(id)?.entry;
