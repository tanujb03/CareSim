import type { ScenarioContent, TurnInput } from '@caresim/contracts';
import { ENGINE_VERSION, keepProven, playTurn, startState, type TurnEvent } from '@caresim/engine';
import { now } from '../../clock.ts';
import type { AttemptDoc, TurnDoc } from '../../data/collections.ts';
import { newId } from '../../ids.ts';

// Visits that nobody has made, for tests of the feedback and for the AI tests in evals.

/** One turn: what was said, which events the Listener hears in it with their quotes, and what was done without words. */
export type Step = {
  readonly text?: string;
  readonly hears?: Readonly<Record<string, string>>;
  readonly unsure?: Readonly<Record<string, string>>;
  readonly body?: readonly NonNullable<TurnInput['body']>[number]['event'][];
  /** What the person in the scene says to it. */
  readonly reply?: string;
};

const heard = (events: Step['hears'], certainty: 'clear' | 'uncertain') =>
  Object.entries(events ?? {}).map(([event, quote]) => ({ event, quote, certainty }));

/** A visit played by the real rules, as the database would hold it. Quotes that are not in the words are thrown away. */
export function playVisit(
  content: ScenarioContent,
  steps: readonly Step[],
  attempt: { _id: string; centreId: string },
) {
  let state = startState(content);
  const turns = steps.map(({ text, hears, unsure, body = [], reply = 'Hmm.' }, i): TurnDoc => {
    if (state.ending !== undefined) throw new Error(`The visit is over before turn ${i + 1}`);
    const moved: TurnEvent[] = body.map((event) => ({ event, from: 'body', source: 'button' }));
    const proven = keepProven(text ?? '', [...heard(hears, 'clear'), ...heard(unsure, 'uncertain')]);
    const played = playTurn(content, state, [...moved, ...proven]);
    if (!played.ok) throw new Error('The rules do not settle');
    state = played.state;
    return {
      ...{ _id: newId(), attemptId: attempt._id, centreId: attempt.centreId, turnId: newId(), n: i + 1 },
      ...{ at: now(), engine: ENGINE_VERSION, events: played.events, state, flower: 'half', cue: 'wary' },
      ran: played.ran.map(({ rule, event }) => ({ rule, event })),
      closes: i === steps.length - 1,
      ...(text === undefined
        ? {}
        : { text, input: 'text' as const, reply: { text: reply, language: 'en', prepared: false } }),
      ...(body.length === 0 ? {} : { body: body.map((event) => ({ event, source: 'button' as const })) }),
    };
  });
  const endedAs = content.endings.find(({ id }) => id === state.ending)?.kind;
  const over = {
    ...{ status: 'completed', n: turns.length, state, garland: turns.map(() => 'half' as const) },
    spokenTurns: turns.filter(({ text }) => text !== undefined).length,
    ...(endedAs ? { endedAs } : {}),
  } satisfies Partial<AttemptDoc>;
  return { turns, over };
}
