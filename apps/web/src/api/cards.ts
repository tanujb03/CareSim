import type { Me } from '@caresim/contracts';
import { queryOptions, skipToken } from '@tanstack/react-query';
import { of } from './data.ts';

export type Card = { id: string; name: string; login: string; code: string };
/** "lost": the people are invited, but the answer with their codes never came. */
export type Cards = { cards: Card[]; lost: boolean };

/**
 * The sign-in codes of the people invited just now. They are secrets, shown once: kept in memory only, for the one who
 * invited, and never asked for again. A page that is loaded again has none.
 */
export const cardsOf = (me: Me) =>
  queryOptions<Cards>({ queryKey: ['cards', ...of(me)], queryFn: skipToken, refetchInterval: false });
