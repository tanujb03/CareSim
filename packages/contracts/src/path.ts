const OUTSIDE_THE_API = ['/health', '/ready'];

/** The full path of a route. Only the two health routes sit outside /api/v1 (contract, section 1). */
export function routePath(path: string): string {
  return OUTSIDE_THE_API.includes(path) ? path : `/api/v1${path}`;
}
