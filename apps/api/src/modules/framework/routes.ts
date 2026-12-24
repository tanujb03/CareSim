import type { Handlers } from '../../http/router.ts';
import type { CourseFramework } from './service.ts';

export const frameworkRoutes = ({ courses, goals }: CourseFramework) =>
  ({
    'frameworks.list': ({ session }) => courses.list(session),
    'frameworks.get': ({ session, params }) => courses.get(session, params.id),
    'frameworks.create': ({ session, body, audit }) => courses.create(session, body, audit),
    'goals.list': ({ session }) => goals.list(session),
    'goals.create': ({ session, body, audit }) => goals.create(session, body, audit),
    'goals.update': ({ session, params, body, audit }) => goals.update(session, params.id, body, audit),
  }) satisfies Handlers;
