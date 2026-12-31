import type { Handlers } from '../../http/router.ts';
import type { DebriefService } from './service.ts';

export const debriefRoutes = ({ get, selfRate, disagree }: DebriefService) =>
  ({
    'debrief.get': ({ session, params }) => get(session, params.id),
    'debrief.selfRate': ({ session, params, body }) => selfRate(session, params.id, body),
    'debrief.disagree': ({ session, params, body, audit }) => disagree(session, params.id, body, audit),
  }) satisfies Handlers;
