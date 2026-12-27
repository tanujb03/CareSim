import type { Handlers } from '../../http/router.ts';
import type { Studio } from './service.ts';

export const studioRoutes = ({ scenarios, versions }: Studio) =>
  ({
    'scenarios.list': ({ session, query }) => scenarios.list(session, query),
    'scenarios.create': ({ session, body, audit }) => scenarios.create(session, body, audit),
    'scenarios.get': ({ session, params }) => scenarios.get(session, params.id),
    'versions.create': ({ session, params, body, audit }) => versions.create(session, params.id, body.from, audit),
    'versions.get': ({ session, params }) => versions.get(session, params.id, params.n),
    'versions.compare': ({ session, signIn, params, query }) =>
      versions.compare(session, params.id, params.n, query.since, signIn.language),
    'versions.save': ({ session, params, body }) => versions.save(session, params.id, params.n, body),
    'versions.check': ({ session, params }) => versions.check(session, params.id, params.n),
    'versions.submit': ({ session, params, body, audit }) =>
      versions.submit(session, params.id, params.n, body.note, audit),
    'versions.decide': ({ session, params, body, audit }) => versions.decide(session, params.id, params.n, body, audit),
    'versions.publish': ({ session, params, audit }) => versions.publish(session, params.id, params.n, audit),
    'versions.suspend': ({ session, params, body, audit }) =>
      versions.suspend(session, params.id, params.n, body.reason, audit),
    'versions.restore': ({ session, params, body, audit }) =>
      versions.restore(session, params.id, params.n, body.reason, audit),
    'versions.retire': ({ session, params, audit }) => versions.retire(session, params.id, params.n, audit),
    'versions.discard': ({ session, params, audit }) => versions.discard(session, params.id, params.n, audit),
  }) satisfies Handlers;
