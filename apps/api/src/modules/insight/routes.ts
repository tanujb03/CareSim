import type { Handlers } from '../../http/router.ts';
import type { InsightService } from './service.ts';

export const insightRoutes = ({ batch }: InsightService) =>
  ({
    'insight.batch': ({ session, signIn, params }) => batch(session, params.id, signIn.language),
  }) satisfies Handlers;
