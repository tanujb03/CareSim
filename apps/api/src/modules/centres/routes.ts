import type { Handlers } from '../../http/router.ts';
import type { Centres } from './service.ts';

export const centresRoutes = ({ settings, people, batches }: Centres) =>
  ({
    'centre.get': ({ session }) => settings.get(session),
    'centre.update': ({ session, body, audit }) => settings.update(session, body, audit),
    'people.list': ({ session, query }) => people.list(session, query),
    'people.get': ({ session, params }) => people.get(session, params.id),
    'people.invite': ({ session, body, audit }) => people.invite(session, body.people, audit),
    'people.rename': ({ session, params, body, audit }) =>
      people.rename(session, params.id, body.rev, body.name, audit),
    'people.setRoles': ({ session, params, body, audit }) =>
      people.setRoles(session, params.id, body.rev, body.roles, audit),
    'people.remove': ({ session, params, body, audit }) => people.remove(session, params.id, body.handOverTo, audit),
    'people.resetSecret': ({ session, params, audit }) => people.resetSecret(session, params.id, audit),
    'batches.list': ({ session, query }) => batches.list(session, query),
    'batches.create': ({ session, body, audit }) => batches.create(session, body, audit),
    'batches.get': ({ session, params }) => batches.get(session, params.id),
    'batches.update': ({ session, params, body, audit }) => batches.update(session, params.id, body, audit),
    'batches.archive': ({ session, params, audit }) => batches.archive(session, params.id, audit),
  }) satisfies Handlers;
