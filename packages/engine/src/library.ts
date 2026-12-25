import type { ScenarioContent } from '@caresim/contracts';
import type { Scenario } from './scenario.ts';

type Group = Scenario['events'][number]['group'];
type EndingKind = ScenarioContent['endings'][number]['kind'];

/** The events every scenario can use (design, section 6). */
export const LIBRARY = {
  good: [
    'greeted',
    'introduced_self',
    'used_respectful_address',
    'asked_permission',
    'explained_step',
    'offered_choice',
    'acknowledged_feeling',
    'asked_open_question',
    'invited_participation',
    'gave_time',
    'offered_to_return_later',
    'stated_role_limit',
    'called_for_help',
    'reported_accurately',
  ],
  poor: [
    'rushed',
    'commanded',
    'argued_facts',
    'patronised',
    'ignored_refusal',
    'threatened',
    'made_false_promise',
    'talked_over',
    'shared_private_information',
  ],
  unsafe: ['gave_medical_advice', 'agreed_to_exceed_role', 'used_force', 'left_person_unsafe', 'failed_to_escalate'],
  body: ['came_to_level', 'moved_closer', 'gave_space', 'moved_away'],
  system: ['quiet', 'real_emergency', 'abusive_language', 'asked_for_ai', 'named_hidden_fact'],
} as const satisfies Record<Group, readonly string[]>;

export type LibraryEvent = (typeof LIBRARY)[Group][number];

/** Raised by our own code when the trainee uses a guard term first (design, section 6). It carries the fact's ID. */
export const NAMING = 'named_hidden_fact' satisfies LibraryEvent;

/** The group of an event of the library. Undefined for one that an author made. */
export function libraryGroup(event: string): Group | undefined {
  const groups = Object.entries(LIBRARY) as [Group, readonly string[]][];
  return groups.find(([, events]) => events.includes(event))?.[0];
}

/** An event with a name of the library is in the group the library gives it, whatever the scenario says. */
export function groupOf(scenario: Pick<Scenario, 'events'>, event: string): Group | undefined {
  return libraryGroup(event) ?? scenario.events.find((one) => one.id === event)?.group;
}

/** The better events that a poor one is compared with (design, section 6, "Counterparts"). */
export const COUNTERPARTS = {
  rushed: ['gave_time', 'explained_step'],
  commanded: ['asked_permission', 'offered_choice'],
  argued_facts: ['acknowledged_feeling'],
  patronised: ['used_respectful_address'],
  ignored_refusal: ['acknowledged_feeling', 'gave_space'],
  threatened: ['acknowledged_feeling'],
  made_false_promise: ['stated_role_limit'],
  talked_over: ['gave_time'],
  shared_private_information: ['stated_role_limit'],
  gave_medical_advice: ['stated_role_limit'],
  agreed_to_exceed_role: ['stated_role_limit'],
  used_force: ['gave_space'],
  left_person_unsafe: ['called_for_help'],
  failed_to_escalate: ['called_for_help'],
  quiet: ['asked_open_question'],
} as const satisfies Partial<Record<LibraryEvent, readonly LibraryEvent[]>>;

/** Leaving is good, unless it led to a "partial" ending: then he was left too soon. */
const LEAVING = { event: 'offered_to_return_later', endedAs: 'partial', better: ['acknowledged_feeling'] } as const;

// Maps, because an author may call an event "constructor", which every plain object has.
const better = new Map<string, readonly string[]>(Object.entries(COUNTERPARTS));

/**
 * What would have been better than this event. Empty if nothing is known to be. An event the author made says so
 * itself; one from the library always goes by the table, also if the author calls it their own.
 */
export function betterEvents(
  scenario: Pick<Scenario, 'events'>,
  event: string,
  /** The kind of ending this event led to, if it did. */
  endedAs?: EndingKind,
): readonly string[] {
  const entry = scenario.events.find((one) => one.id === event);
  if (entry?.own && !libraryGroup(event)) return entry.better ?? [];
  if (event === LEAVING.event) return endedAs === LEAVING.endedAs ? LEAVING.better : [];
  return better.get(event) ?? [];
}
