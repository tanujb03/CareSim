import { LIBRARY, type LibraryEvent } from '@caresim/engine';

const ALL: ReadonlySet<unknown> = new Set(Object.values(LIBRARY).flat());
/** The events that this product has words for. An author's own ones have a name in the scenario. */
export const EVENT_WORDS = { has: (event: unknown): event is LibraryEvent => ALL.has(event) };
/** What can bring a secret out: something good that a trainee says or does, or naming it. */
export const OPENING: readonly LibraryEvent[] = [...LIBRARY.good, ...LIBRARY.body, 'named_hidden_fact'];
