import type { Control } from '@caresim/ui';
import { addControls, controlOf, type NamedControl } from './list.ts';

// The controls of a trainer's review, by name, as in list.ts. They load with its pages, "@caresim/copilot/review",
// because every page loads list.ts, and a page must stay under the limit of design section 20.

export const REVIEW = {
  'queue.view': { route: 'review.queue', risk: 'safe' },
  'queue.batch': { route: 'review.queue', risk: 'safe' },
  'queue.row': { risk: 'safe' },
  'queue.openOne': { risk: 'safe' },

  'review.back': { risk: 'safe' },
  'review.next': { risk: 'safe' },
  'review.previous': { risk: 'safe' },
  'review.goTo': { risk: 'safe' },
  'review.turn': { risk: 'safe' },
  // Opens the box. Nothing is sent before "Add it".
  'review.comment': { risk: 'safe' },
  'review.commentText': { risk: 'change', holds: 'words' },
  // What this trainer wrote before may name a person.
  'review.commentBefore': { risk: 'change', closed: true },
  'review.commentSend': { route: 'review.comment', risk: 'change' },
  'review.commentKeep': { risk: 'safe' },
} as const satisfies Record<string, NamedControl>;

export type ReviewControlName = keyof typeof REVIEW;
addControls(REVIEW);

/** What a component of the review needs to register it, as "control" of list.ts. */
export const control = (name: ReviewControlName, item?: string): Control => controlOf(name, REVIEW[name], item);
