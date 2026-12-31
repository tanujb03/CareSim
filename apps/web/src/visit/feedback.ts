import type { AnswerOf, Me } from '@caresim/contracts';
import { queryOptions } from '@tanstack/react-query';
import { call } from '../api/call.ts';
import { again, of } from '../api/data.ts';

/** API 5: while the feedback is being prepared, every 2 seconds for 30 seconds, then every 10. */
const [SOON, LATER] = [2000, 10_000];
const TIMES_SOON = 15;

export const feedbackKey = (me: Me, id: string) => ['feedback', ...of(me), id];

type Answer = AnswerOf<'debrief.get'>;
export const isPreparing = (answer: Answer | undefined): boolean =>
  answer !== undefined && !('selfRatingNeeded' in answer) && answer.status === 'preparing';

/** The feedback on a visit. Until they have said how it went, only that this is missing. */
export const feedback = (me: Me, id: string) =>
  queryOptions({
    queryKey: feedbackKey(me, id),
    queryFn: ({ signal }) => call('debrief.get', { params: { id } }, { signal }),
    refetchInterval: ({ state }) =>
      again(state) ?? (isPreparing(state.data) ? (state.dataUpdateCount <= TIMES_SOON ? SOON : LATER) : false),
  });
