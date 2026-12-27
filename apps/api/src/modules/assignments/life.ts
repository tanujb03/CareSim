import type { AssignmentDoc } from '../../data/collections.ts';

export type Status = AssignmentDoc['status'];
export type Act = 'open' | 'close' | 'reopen';

/** The table of SDD 5.2, and nothing else is possible. The due date closes nothing, and nothing goes back to a draft. */
export const LIFE: { readonly [A in Act]: { readonly from: Status; readonly to: Status } } = {
  open: { from: 'draft', to: 'open' },
  close: { from: 'open', to: 'closed' },
  reopen: { from: 'closed', to: 'open' },
};
export const ACTS = Object.keys(LIFE) as Act[];
