import type { Control } from '@caresim/ui';
import { addControls, controlOf, type NamedControl } from './list.ts';

// The controls of a trainer's review, by name, as in list.ts. They load with its pages, "@caresim/copilot/review",
// because every page loads list.ts, and a page must stay under the limit of design section 20.

export const REVIEW = {
  'queue.view': { route: 'review.queue', risk: 'safe' },
  'queue.batch': { route: 'review.queue', risk: 'safe' },
  'queue.row': { risk: 'safe' },
  'queue.openOne': { risk: 'safe' },
  'queue.several': { risk: 'safe' },
  'group.ready': { risk: 'safe' },
  'group.alone': { risk: 'safe' },
  'group.mark': { route: 'review.completeGroup', path: '/api/v1/review/complete-group', risk: 'critical' },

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
  // Each opens a box. Nothing is sent before its own button.
  // The words of a goal may name what the trainee never found out (INV-01).
  'review.change': { risk: 'safe', holds: 'words' },
  'review.finish': { risk: 'safe' },

  // The trainer's own judgement is the point of it, so all of it is closed.
  'scores.result': { risk: 'change', closed: true },
  'scores.save': { route: 'review.scores', risk: 'change', closed: true },

  'override.result': { risk: 'change' },
  'override.why': { risk: 'change', holds: 'words' },
  'override.turns': { risk: 'change' },
  'override.save': { route: 'review.override', path: '/api/v1/review/attempts/:id/overrides', risk: 'critical' },
  'override.keep': { risk: 'safe' },

  'finish.strength': { risk: 'change', holds: 'words' },
  'finish.note': { risk: 'change', holds: 'words' },
  'finish.mark': { route: 'review.complete', path: '/api/v1/review/attempts/:id/complete', risk: 'critical' },
  'finish.later': { risk: 'safe' },
} as const satisfies Record<string, NamedControl>;

export type ReviewControlName = keyof typeof REVIEW;
addControls(REVIEW);

/** What a component of the review needs to register it, as "control" of list.ts. */
export const control = (name: ReviewControlName, item?: string): Control => controlOf(name, REVIEW[name], item);
