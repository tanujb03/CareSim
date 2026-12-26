import { findQuote, type HeardEvent } from '@caresim/engine';

// The two jobs of a turn that need an AI (SDD 10.1), as this module sees them. S3-04 builds the real ones, in
// packages/ai. Until then, and in tests always, a stand-in answers from a table.

export type Heard = {
  readonly text: string;
  readonly language: string;
  /** What may be heard in this scenario. */
  readonly events: readonly string[];
};
export type Asked = {
  readonly language: string;
  /** The stage after the rules have run. */
  readonly stage: string;
  /** What was just seen or heard, in order. */
  readonly events: readonly string[];
  /** The visit ends with this turn, so the character closes the conversation (SDD 5.3). */
  readonly closing: boolean;
};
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
