import type { ErrorCode, Version } from '@caresim/contracts';
import type { Session } from '../../http/session.ts';

export type Status = Version['status'];

/** What somebody does with a version. "save" changes what is in it, all others what it is. */
export type Act = 'save' | 'submit' | 'return' | 'approve' | 'publish' | 'suspend' | 'restore' | 'retire' | 'discard';
type Who = 'trainer' | 'author' | 'reviewer' | 'manager';
type Step = {
  readonly from: readonly Status[];
  readonly to: Status | 'removed';
  readonly by: readonly Who[];
  /** Nobody judges what they wrote themselves (SDD 17.2). */
  readonly notByWriters?: true;
};

/**
 * The life of a version: the table of SDD 5.1, and nothing else is possible. "in_review" is skipped by one way only,
 * which nobody asks for: a trainer sends an ordinary scenario, and the centre lets trainers publish directly.
 */
export const LIFE: { readonly [A in Act]: Step } = {
  save: { from: ['draft'], to: 'draft', by: ['trainer'] },
  submit: { from: ['draft'], to: 'in_review', by: ['author'] },
  return: { from: ['in_review'], to: 'draft', by: ['reviewer'] },
  approve: { from: ['in_review'], to: 'approved', by: ['reviewer'], notByWriters: true },
  publish: { from: ['approved'], to: 'published', by: ['trainer'] },
  suspend: { from: ['published'], to: 'suspended', by: ['author', 'reviewer', 'manager'] },
  restore: { from: ['suspended'], to: 'published', by: ['reviewer'], notByWriters: true },
  retire: { from: ['published', 'suspended'], to: 'retired', by: ['author', 'manager'] },
  discard: { from: ['draft'], to: 'removed', by: ['author'] },
};
export const ACTS = Object.keys(LIFE) as Act[];
/** Only one of these at a time in a scenario. An approved one does not count: nothing in it can be mended any more. */
export const UNFINISHED: readonly Status[] = ['draft', 'in_review'];

export type Asking = {
  readonly roles: Session['roles'];
  /** They made this version, or whoever did is no trainer here any more. */
  readonly isAuthor: boolean;
  /** They wrote any part of it. */
  readonly hasWritten: boolean;
};

/** Why somebody may not do this now, or nothing if they may. */
export function whyNot(act: Act, status: Status, { roles, isAuthor, hasWritten }: Asking): ErrorCode | undefined {
  const { from, by, notByWriters } = LIFE[act];
  const isOneOf = (who: Who) => (who === 'author' ? isAuthor && roles.includes('trainer') : roles.includes(who));
  if (!by.some(isOneOf)) return 'FORBIDDEN';
  if (!from.includes(status)) return 'INVALID_STATE';
  return notByWriters && hasWritten ? 'SEPARATION_OF_DUTY' : undefined;
}
