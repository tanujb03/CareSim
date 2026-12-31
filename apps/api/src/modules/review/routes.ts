import type { Handlers } from '../../http/router.ts';
import type { ReviewService } from './service.ts';

export const reviewRoutes = (review: ReviewService) =>
  ({
    'review.queue': ({ session, query }) => review.queue(session, query),
    'review.get': ({ session, params, audit }) => review.get(session, params.id, audit),
    'review.scores': ({ session, params, body, audit }) => review.scores(session, params.id, body, audit),
    'review.override': ({ session, params, body, audit }) => review.override(session, params.id, body, audit),
    'review.comment': ({ session, params, body, audit }) => review.comment(session, params.id, body, audit),
    'review.complete': ({ session, params, body, audit }) => review.complete(session, params.id, body, audit),
    'review.completeGroup': ({ session, signIn, body, audit }) =>
      review.completeGroup(session, body, signIn.language, audit),
  }) satisfies Handlers;
