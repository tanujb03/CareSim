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
  'health.live': ['GET', '/health'],
} as const satisfies Addresses;

export type Called = keyof typeof ADDRESSES;
