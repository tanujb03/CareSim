import type { Assignment, RequestOf } from '@caresim/contracts';
import type { Saved } from '../centre/drafts.ts';

/** What the page holds while somebody sets a visit. `recipientIds`: null is everybody in the batch. */
export type Values = {
  batchId: string;
  recipientIds: string[] | null;
  mode: Assignment['mode'];
  languages: string[];
  inputs: Assignment['inputs'];
  due: string;
  limit: number | null;
  camera: Assignment['camera'];
  supervised: boolean;
};
type Body = NonNullable<RequestOf<'assignments.update'>['body']>;

/** Only what its kind has (design 5.4). What was chosen for the other kind stays on the page, and is not sent. */
export const fitting = (values: Values): Values =>
  values.mode === 'independent' ? values : { ...values, limit: null, camera: 'off', supervised: false };

/**
 * After saving: what the API has now. What only an independent visit has stays in the form of a guided one, so that
 * somebody who chose the wrong kind for a moment loses nothing.
 */
export const keeping = (saved: Values, { limit, camera, supervised }: Values): Values =>
  saved.mode === 'independent' ? saved : { ...saved, limit, camera, supervised };

/** The words under the title of one visit: whether it is open, and its last day, ahead or over. */
export function lineOf(status: 'open' | 'closed', hasPassed: boolean) {
  if (status === 'open') return hasPassed ? 'openWasDue' : 'openUntil';
  return hasPassed ? 'closedWasDue' : 'closedIsDue';
}

/** What the API gets of some of them. Hints go with the kind. */
export const bodyOf = (some: Partial<Values>): Omit<Body, 'rev'> => ({
  ...some,
  ...(some.mode ? { hints: some.mode === 'guided' } : {}),
});

export const savedOf = (one: Assignment): Saved<Values> => {
  const { rev, batchId, recipientIds, mode, languages, inputs, due, limit, camera, supervised } = one;
  const values = { batchId, mode, languages, inputs, due, camera, supervised };
  return { rev, values: { ...values, recipientIds: recipientIds ?? null, limit: limit ?? null } };
};
