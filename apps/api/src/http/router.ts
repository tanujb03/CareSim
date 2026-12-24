import { timingSafeEqual } from 'node:crypto';
import {
  type AnswerOf,
  allowed,
  type CheckedRequestOf,
  type ErrorCode,
  maxRequestBytes,
  ROUTE_IDS,
  ROUTES,
  type RouteEntry,
  type RouteId,
} from '@caresim/contracts';
import express, { type NextFunction, type Request, type Response, Router } from 'express';
import { z } from 'zod';
import { ApiError } from './errors.ts';
import type { Limiter } from './limits.ts';
import type { FindSession, Session } from './session.ts';

type Routes = typeof ROUTES;
/** Streams come with the first route that has one (S3-02). */
type Answerable = { [K in RouteId]: Routes[K]['output'] extends { kind: 'stream' } ? never : K }[RouteId];

/** A checked request: everything here has passed the route's own schemas. */
export type Call<K extends RouteId> = CheckedRequestOf<K> & {
  readonly session: Routes[K]['scope'] extends 'public' ? undefined : Session;
  readonly requestId: string;
};
export type Handlers = { readonly [K in Answerable]?: (call: Call<K>) => Promise<AnswerOf<K>> };

/** What the server remembers about a request while it works on it. */
export type Locals = {
  requestId: string;
  route?: RouteId;
  session?: Session | undefined;
  code?: ErrorCode;
};
export type Answer = Response<unknown, Locals>;

export type RouterParts = {
  readonly handlers: Handlers;
  readonly findSession: FindSession;
  readonly limiter: Limiter;
  readonly edgeSecret: string;
  /** Says 501 for a route of the list that is not built yet. Otherwise it answers like an address that does not exist. */
  readonly showMissing: boolean;
};

const same = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

/** The visitor's address as our web app reports it. Without its secret, the header is ignored (SDD 17.1). */
function addressOf(req: Request, edgeSecret: string): string {
  const visitor = req.get('x-caresim-visitor');
  if (visitor && same(req.get('x-caresim-edge') ?? '', edgeSecret)) return visitor;
  return req.socket.remoteAddress ?? 'unknown';
}

function check(schema: z.ZodType | undefined, value: unknown): unknown {
  const read = (schema ?? z.strictObject({})).safeParse(value);
  if (read.success) return read.data;
  const fields = read.error.issues.map((issue) => ({ field: issue.path.join('.'), problem: issue.message }));
  throw new ApiError('VALIDATION_FAILED', { details: { fields } });
}

function checkBody({ body }: RouteEntry, bytes: Buffer): unknown {
  if (body && 'kind' in body) return new Uint8Array(bytes);
  if (!body) {
    if (bytes.length > 0) throw new ApiError('VALIDATION_FAILED');
    return undefined;
  }
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new ApiError('VALIDATION_FAILED');
  }
  return check(body, value);
}

function mayCall(id: RouteId, session: Session | undefined): void {
  if (allowed('public', id)) return;
  if (!session) throw new ApiError('UNAUTHENTICATED');
  const { roles, guests }: RouteEntry = ROUTES[id];
  if (session.guestVisit !== undefined && !guests) throw new ApiError('FORBIDDEN');
  // Someone who belongs to no centre has no role, and is still signed in.
  if (!roles.includes('signed in') && !session.roles.some((role) => allowed(role, id))) throw new ApiError('FORBIDDEN');
}

function send(res: Answer, { output, status }: RouteEntry, answer: unknown): void {
  res.status(status);
  if ('kind' in output) {
    if (output.kind === 'nothing') res.end();
    else if (output.kind === 'file') res.type(output.type).send(Buffer.from(answer as Uint8Array));
    else throw new Error('Streams are not built yet');
    return;
  }
  // The last gate: a field the contract does not name fails here, and never reaches a browser.
  res.json(output.parse(answer));
}

/** Every route of the list, and no other. */
export function createRouter({ handlers, findSession, limiter, edgeSecret, showMissing }: RouterParts): Router {
  const router = Router();
  for (const id of ROUTE_IDS) {
    const route: RouteEntry = ROUTES[id];
    // The list ties each handler to its own shapes. Inside this loop that tie cannot be written down.
    const handler = handlers[id as Answerable] as ((call: unknown) => Promise<unknown>) | undefined;
    if (!handler && !showMissing) continue;

    const read = express.raw({ type: () => true, limit: maxRequestBytes(id), inflate: false });
    const before = async (req: Request, res: Answer, next: NextFunction) => {
      res.locals.route = id;
      if (!handler) {
        res.status(501).json({ notBuilt: id });
        return;
      }
      const session = await findSession(req);
      res.locals.session = session;
      await limiter.count(route.limit, ['caller', 'address'], {
        address: addressOf(req, edgeSecret),
        userId: session?.userId,
      });
      mayCall(id, session);
      next();
    };
    const work = async (req: Request, res: Answer) => {
      const { session, requestId } = res.locals;
      const params = route.params ? check(route.params, req.params) : undefined;
      const query = check(route.query, req.query);
      const body = checkBody(route, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
      const login = body && typeof body === 'object' && 'login' in body ? String(body.login).toLowerCase() : undefined;
      const who = { address: addressOf(req, edgeSecret), userId: session?.userId, login };
      await limiter.count(route.limit, ['login'], who);
      try {
        send(res, route, await handler?.({ params, query, body, session, requestId }));
      } catch (error) {
        if (error instanceof ApiError) await limiter.wasWrong(route.limit, error.code, who);
        throw error;
      }
    };
    router[route.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch'](route.path, before, read, work);
  }
  return router;
}

export const missingRoutes = (handlers: Handlers): RouteId[] => ROUTE_IDS.filter((id) => !(id in handlers));
