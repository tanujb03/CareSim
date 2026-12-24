import type { Handlers } from '../../http/router.ts';
import type { Centres } from './service.ts';

export const centresRoutes = ({ people }: Centres) =>
  ({
    'people.list': ({ session, query }) => people.list(session, query),
    'people.get': ({ session, params }) => people.get(session, params.id),
    'people.invite': ({ session, body, audit }) => people.invite(session, body.people, audit),
    'people.setRoles': ({ session, params, body, audit }) =>
      people.setRoles(session, params.id, body.rev, body.roles, audit),
    'people.remove': ({ session, params, body, audit }) => people.remove(session, params.id, body.handOverTo, audit),
    'people.resetSecret': ({ session, params, audit }) => people.resetSecret(session, params.id, audit),
  }) satisfies Handlers;
