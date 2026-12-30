import type { ScenarioContent } from '@caresim/contracts';
import { findQuote, type HeardEvent, type State } from '@caresim/engine';
import type { Neutral } from './neutral.ts';

// The two jobs of a turn that need an AI (SDD 10.1), as this module sees them. The real ones are in
// ai-minds.ts. In tests, and in development without settings for an AI, a stand-in answers from a table.

/** What was said before this turn, and what is known of the visit. */
export type Moment = {
  readonly content: ScenarioContent;
  /** The state this turn began with. */
  readonly before: State;
  /** The oldest first. `by`: the ID of the character. Missing: the trainee. */
  readonly lines: readonly { readonly by?: string; readonly text: string }[];
  readonly neutral: Neutral;
};
/** Read from the database only when it is asked for, and then once in a turn. */
type OfMoment = { readonly moment: () => Promise<Moment> };

export type Heard = OfMoment & {
  readonly text: string;
  readonly language: string;
  /** What may be heard in this scenario. */
  readonly events: readonly string[];
};
export type Asked = OfMoment & {
  readonly language: string;
  /** What the trainee has just said. */
  readonly text: string;
  /** The state after the rules have run. */
  readonly state: State;
  /** Who answers, by the ID of the character. */
  readonly speaker: string;
  /** What was just seen or heard, in order. */
  readonly events: readonly string[];
  /** The visit ends with this turn, so the character closes the conversation (SDD 5.3). */
  readonly closing: boolean;
};
/** Nobody can listen before tomorrow: every AI service has been asked as often as it may be in a day. */
export class NoCallLeft extends Error {}

export type Minds = {
  /** Throws if no service can answer. Then the turn is not saved, and can be sent again. */
  listen(heard: Heard, signal: AbortSignal): Promise<readonly HeardEvent[]>;
  /** Throws if no service can answer. Then a prepared line takes its place. */
  reply(asked: Asked, signal: AbortSignal): Promise<string>;
};

type StandIn = {
  /** What is heard for which words. Without it, an event is heard when its name is said: "asked permission". */
  readonly hears?: Readonly<Record<string, HeardEvent['event']>>;
  /** How long each of the two jobs takes, in milliseconds. */
  readonly delay?: number;
};

/** Never an AI, and it never says so: what it replies is one of his prepared lines, chosen by whoever asked. */
export function standIn({ hears, delay = 0 }: StandIn = {}): Minds {
  const wait = () => (delay > 0 ? new Promise<void>((later) => setTimeout(later, delay)) : undefined);
  return {
    async listen({ text, events }) {
      await wait();
      const table = Object.entries(hears ?? Object.fromEntries(events.map((id) => [id.replaceAll('_', ' '), id])));
      return table.flatMap(([quote, event]) =>
        findQuote(text, quote) === undefined ? [] : [{ event, quote, certainty: 'clear' as const }],
      );
    },
    async reply() {
      await wait();
      throw new Error('The stand-in has no words of its own');
    },
  };
}
