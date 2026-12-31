import type { ROUTES, RouteId } from '@caresim/contracts';

type Of<K extends RouteId> = (typeof ROUTES)[K];
type Addresses = { [K in RouteId]?: readonly [method: Of<K>['method'], path: Of<K>['path']] };

/**
 * The routes this app calls. TypeScript compares each with the route list, so none can differ from it. The list itself
 * would bring every schema of the API into every page.
 */
export const ADDRESSES = {
  'auth.signIn': ['POST', '/api/v1/auth/sign-in'],
  'auth.activate': ['POST', '/api/v1/auth/activate'],
  'me.get': ['GET', '/api/v1/me'],
  'me.update': ['PATCH', '/api/v1/me'],
  'me.switch': ['POST', '/api/v1/me/membership'],
  'me.changeSecret': ['POST', '/api/v1/me/secret'],
  'me.sessions': ['GET', '/api/v1/me/sessions'],
  'me.endSession': ['POST', '/api/v1/me/sessions/:id/end'],
  'auth.signOut': ['POST', '/api/v1/auth/sign-out'],
  'notifications.list': ['GET', '/api/v1/notifications'],
  'notifications.read': ['POST', '/api/v1/notifications/read'],
  'me.confirm': ['POST', '/api/v1/confirmations'],
  'centre.get': ['GET', '/api/v1/centre'],
  'centre.update': ['PATCH', '/api/v1/centre'],
  'people.list': ['GET', '/api/v1/people'],
  'people.get': ['GET', '/api/v1/people/:id'],
  'people.invite': ['POST', '/api/v1/people'],
  'people.rename': ['PATCH', '/api/v1/people/:id'],
  'people.setRoles': ['PUT', '/api/v1/people/:id/roles'],
  'people.remove': ['POST', '/api/v1/people/:id/remove'],
  'people.resetSecret': ['POST', '/api/v1/people/:id/reset'],
  'batches.list': ['GET', '/api/v1/batches'],
  'batches.get': ['GET', '/api/v1/batches/:id'],
  'batches.create': ['POST', '/api/v1/batches'],
  'batches.update': ['PATCH', '/api/v1/batches/:id'],
  'batches.archive': ['POST', '/api/v1/batches/:id/archive'],
  'assignments.list': ['GET', '/api/v1/assignments'],
  'assignments.create': ['POST', '/api/v1/assignments'],
  'assignments.get': ['GET', '/api/v1/assignments/:id'],
  'assignments.update': ['PATCH', '/api/v1/assignments/:id'],
  'assignments.open': ['POST', '/api/v1/assignments/:id/open'],
  'assignments.close': ['POST', '/api/v1/assignments/:id/close'],
  'assignments.reopen': ['POST', '/api/v1/assignments/:id/reopen'],
  'assignments.progress': ['GET', '/api/v1/assignments/:id/progress'],
  'scenarios.list': ['GET', '/api/v1/scenarios'],
  'scenarios.create': ['POST', '/api/v1/scenarios'],
  'scenarios.get': ['GET', '/api/v1/scenarios/:id'],
  'versions.create': ['POST', '/api/v1/scenarios/:id/versions'],
  'versions.get': ['GET', '/api/v1/scenarios/:id/versions/:n'],
  'versions.save': ['PUT', '/api/v1/scenarios/:id/versions/:n'],
  'versions.submit': ['POST', '/api/v1/scenarios/:id/versions/:n/submit'],
  'versions.suspend': ['POST', '/api/v1/scenarios/:id/versions/:n/suspend'],
  'versions.restore': ['POST', '/api/v1/scenarios/:id/versions/:n/restore'],
  'versions.retire': ['POST', '/api/v1/scenarios/:id/versions/:n/retire'],
  'versions.discard': ['POST', '/api/v1/scenarios/:id/versions/:n/discard'],
  'goals.list': ['GET', '/api/v1/goals'],
  'goals.create': ['POST', '/api/v1/goals'],
  'frameworks.get': ['GET', '/api/v1/frameworks/:id'],
  'frameworks.list': ['GET', '/api/v1/frameworks'],
  'audit.list': ['GET', '/api/v1/audit'],
  'attempts.start': ['POST', '/api/v1/attempts'],
  'attempts.get': ['GET', '/api/v1/attempts/:id'],
  'attempts.turn': ['POST', '/api/v1/attempts/:id/turns'],
  'attempts.heartbeat': ['POST', '/api/v1/attempts/:id/heartbeat'],
  'attempts.move': ['POST', '/api/v1/attempts/:id/device'],
  'health.live': ['GET', '/health'],
} as const satisfies Addresses;

export type Called = keyof typeof ADDRESSES;
