import type { Handlers } from '../../http/router.ts';
import type { Assignments } from './service.ts';

export const assignmentsRoutes = (assignments: Assignments) =>
  ({
    'assignments.list': ({ session, signIn, query }) => assignments.list(session, query, signIn.language),
    'assignments.create': ({ session, signIn, body, audit }) =>
      assignments.create(session, body, signIn.language, audit),
    'assignments.get': ({ session, signIn, params }) => assignments.get(session, params.id, signIn.language),
    'assignments.update': ({ session, signIn, params, body, audit }) =>
      assignments.update(session, params.id, body, signIn.language, audit),
    'assignments.open': ({ session, signIn, params, audit }) =>
      assignments.open(session, params.id, signIn.language, audit),
    'assignments.close': ({ session, signIn, params, audit }) =>
      assignments.close(session, params.id, signIn.language, audit),
    'assignments.reopen': ({ session, signIn, params, body, audit }) =>
      assignments.reopen(session, params.id, body.due, signIn.language, audit),
    'assignments.progress': ({ session, params }) => assignments.progress(session, params.id),
  }) satisfies Handlers;
