import type { Handlers } from '../../http/router.ts';
import type { Notify } from './service.ts';

export const notifyRoutes = (notify: Notify) =>
  ({
    'notifications.list': ({ session, query }) => notify.list(session, query),
    'notifications.read': ({ session, body }) => notify.read(session, body),
  }) satisfies Handlers;
