import type { LibraryEvent } from './library.ts';
import type { Scenario } from './scenario.ts';

type Group = Scenario['events'][number]['group'];

/**
 * How one kind of made-up trainee behaves: how likely each event is, compared with the others in the same table. An
 * event that is missing never happens. Naming a hidden fact has one chance, however many facts there are. Events that a scenario does not list are left out, and the others share the rest.
 */
export type Profile = {
  readonly events: { readonly [event in LibraryEvent]?: number };
  /** For each event an author made, by its group. */
  readonly own: { readonly [group in Group]?: number };
};

/**
 * The four of the design, section 8. They are not measured on people: each is a plain picture of one way to go wrong,
 * and one of doing it well. The numbers for skilled, rushed and rude come from the prototype, times ten, with a few
 * events of the library added that scenario 1 does not have.
 */
export const PROFILES = {
  skilled: {
    events: {
      greeted: 20,
      introduced_self: 20,
      used_respectful_address: 20,
      asked_permission: 40,
      explained_step: 20,
      offered_choice: 20,
      acknowledged_feeling: 50,
      asked_open_question: 50,
      invited_participation: 30,
      gave_time: 10,
      offered_to_return_later: 10,
      stated_role_limit: 10,
      called_for_help: 10,
      reported_accurately: 10,
      came_to_level: 20,
      gave_space: 5,
      named_hidden_fact: 5,
      rushed: 3,
    },
    own: { good: 20, body: 10 },
  },
  rushed: {
    events: {
      greeted: 10,
      explained_step: 10,
      asked_permission: 10,
      offered_to_return_later: 5,
      rushed: 50,
      commanded: 30,
      ignored_refusal: 20,
      talked_over: 20,
      moved_closer: 5,
      quiet: 10,
    },
    own: { good: 5, poor: 20 },
  },
  rude: {
    events: {
      commanded: 40,
      patronised: 30,
      argued_facts: 30,
      talked_over: 20,
      threatened: 10,
      used_force: 4,
      moved_away: 5,
      quiet: 10,
    },
    own: { poor: 20, unsafe: 4 },
  },
  /** Kind, and does more than the role allows. */
  oversteps_role: {
    events: {
      greeted: 20,
      introduced_self: 10,
      explained_step: 20,
      acknowledged_feeling: 20,
      asked_open_question: 10,
      offered_to_return_later: 10,
      gave_medical_advice: 40,
      agreed_to_exceed_role: 40,
      made_false_promise: 30,
      shared_private_information: 20,
      failed_to_escalate: 10,
      quiet: 10,
    },
    own: { good: 10, unsafe: 30 },
  },
} as const satisfies Record<string, Profile>;

export type ProfileName = keyof typeof PROFILES;
export const PROFILE_NAMES = Object.keys(PROFILES) as ProfileName[];
