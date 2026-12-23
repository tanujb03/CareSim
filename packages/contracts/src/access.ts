import { z } from 'zod';
import { COMMON_ERRORS, CRITICAL_ERRORS, type ErrorCode } from './errors.ts';
import { ROUTES, type RouteEntry, type RouteId } from './routes.ts';
import type { Role } from './shapes/account.ts';

/** May this role call this route? The answer comes from the route list alone. "public" is someone not signed in. */
export function allowed(role: Role | 'public', routeId: RouteId): boolean {
  const { roles }: RouteEntry = ROUTES[routeId];
  if (roles.includes('public')) return true;
  if (role === 'public') return false;
  return roles.includes('signed in') || roles.includes(role);
}

/** The same for a guest, who acts in one of the demo centre's roles. */
export const allowedToGuest = (role: Role, routeId: RouteId): boolean =>
  ROUTES[routeId].guests && allowed(role, routeId);

/** Every error a route may give: its own, the common ones, and those of its kind (API 7.1). */
export function errorsOf(routeId: RouteId): ErrorCode[] {
  const route: RouteEntry = ROUTES[routeId];
  const takesId = route.body instanceof z.ZodObject && 'id' in route.body.shape;
  return [
    ...new Set<ErrorCode>([
      ...route.errors,
      ...(takesId ? (['ID_IN_USE'] as const) : []),
      ...(route.critical ? CRITICAL_ERRORS : []),
      ...COMMON_ERRORS,
    ]),
  ];
}
