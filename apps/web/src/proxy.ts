import { type NextRequest, NextResponse } from 'next/server';

export const config = { matcher: ['/api/:path*', '/health'] };

const OURS = 'x-caresim-';

function setting(name: 'API_ORIGIN' | 'EDGE_SECRET'): string {
  const value = process.env[name];
  if (!value) throw new Error(`The web app needs the setting ${name}`);
  return value;
}

/**
 * Passes /api on to the API and says who is calling (SDD 17.1). Only here is the visitor's address known:
 * the API sees every call come from Vercel. The answer is not touched, so a stream arrives line by line.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) if (name.startsWith(OURS)) headers.delete(name);
  headers.set(`${OURS}edge`, setting('EDGE_SECRET'));
  // Vercel writes this header itself, and drops the one a visitor sent. The first address is the visitor's.
  const visitor = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (visitor) headers.set(`${OURS}visitor`, visitor);
  return NextResponse.rewrite(new URL(pathname + search, setting('API_ORIGIN')), { request: { headers } });
}
