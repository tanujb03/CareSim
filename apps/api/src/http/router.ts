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
import type { ClientSession } from 'mongodb';
import { z } from 'zod';
import type { Audit, AuditEntry } from '../data/audit.ts';
import { same } from '../keyed.ts';
import { type Browser, browserOf } from './browser.ts';
import type { UseConfirmation } from './confirmation.ts';
import { type MustConsent, NEEDS_CONSENT } from './consent.ts';
import { type Device, deviceOf } from './device.ts';
import { ApiError } from './errors.ts';
import type { Limiter } from './limits.ts';
import type { FindSession, OwnDevice, Session, SignIn } from './session.ts';
import { createStream, type OpenStream, type Stream } from './stream.ts';

type Routes = typeof ROUTES;
type StreamOf<K extends RouteId> = Routes[K]['output'] extends { kind: 'stream'; events: infer E }
  ? E extends Readonly<Record<string, z.ZodType>>
    ? Stream<E>
    : never
  : undefined;

/** A checked request: everything here has passed the route's own schemas. */
export type Call<K extends RouteId> = CheckedRequestOf<K> & {
  readonly session: Routes[K]['scope'] extends 'public' ? undefined : Session;
  readonly signIn: Routes[K]['scope'] extends 'public' ? undefined : SignIn;
  readonly browser: Browser;
  /** What the browser sent to show that it is the active device of an attempt (API 2.3). Not checked yet. */
  readonly device: Device | undefined;
  readonly requestId: string;
  /** Only for the routes that the list marks for the audit log. */
  readonly audit: Routes[K]['audit'] extends true ? AuditOfCall : undefined;
  /** Only for the routes that answer with events (API 5). Such a handler gives nothing back. */
  readonly stream: StreamOf<K>;
};
export type AuditOfCall = {
  /** In the same transaction as the change. `by` is for signing in, where the call itself has no session yet. */
  record(
    what: AuditEntry | readonly AuditEntry[],
    options?: { readonly session?: ClientSession; readonly by?: Session },
  ): Promise<void>;
  /** For the same request sent again: the first one was recorded. */
  nothingChanged(): void;
};
export type Handlers = {
  readonly [K in RouteId]?: (call: Call<K>) => Promise<StreamOf<K> extends undefined ? AnswerOf<K> : void>;
};

/** What the server remembers about a request while it works on it. */
export type Locals = {
  requestId: string;
  route?: RouteId;
  session?: Session | undefined;
  signIn?: SignIn | undefined;
  code?: ErrorCode;
  /** Once it has begun, an error is told in it. */
  stream?: OpenStream;
};
export type Answer = Response<unknown, Locals>;

export type RouterParts = {
  readonly handlers: Handlers;
  readonly findSession: FindSession;
  readonly ownDevice: OwnDevice;
  readonly limiter: Limiter;
  readonly confirmations: UseConfirmation;
  readonly mustConsent: MustConsent;
  readonly audit: Audit;
  /** The web app's own address. */
  readonly webOrigin: string;
  /** Says 501 for a route of the list that is not built yet. Otherwise it answers like an address that does not exist. */
  readonly showMissing: boolean;
  /** Milliseconds between two lines that only keep a stream open. */
  readonly keepAlive?: number;
};

/** The visitor's address as our web app reports it. app.ts has already refused every call that skipped the web app. */
const addressOf = (req: Request): string => req.get('x-caresim-visitor') ?? req.socket.remoteAddress ?? 'unknown';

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

/** A call that changes something must come from our own pages, and once signed in, prove it (API 2.2). */
function isFromOurPages(req: Request, id: RouteId, webOrigin: string, signIn: SignIn | undefined): void {
  if (ROUTES[id].method === 'GET') return;
  if (req.get('origin') !== webOrigin) throw new ApiError('CSRF_FAILED');
  // Signing in has no value yet, even in a browser where someone else is still signed in.
  if (allowed('public', id) || !signIn) return;
  if (!same(req.get('x-anti-forgery') ?? '', signIn.antiForgery)) throw new ApiError('CSRF_FAILED');
}

/** The one answer to "may this person call this route?". A guest, and someone without a role, are thought of here. */
export function mayCall({ roles, guestVisit }: Session, id: RouteId): boolean {
  const route: RouteEntry = ROUTES[id];
  if (allowed('public', id)) return true;
  if (guestVisit !== undefined && !route.guests) return false;
  // Someone who belongs to no centre has no role, and is still signed in.
  return route.roles.includes('signed in') || roles.some((role) => allowed(role, id));
}

/** All guests are the same few people, so each visit is counted by itself. */
const callerIn = (session: Session | undefined) => session?.guestVisit ?? session?.userId;

/** What is marked as coming from the Copilot stops here, whatever else it brings (INV-10). */
function refuseCopilot(req: Request, id: RouteId): void {
  if (ROUTES[id].copilot !== 'allowed' && req.get('x-acting') !== undefined) throw new ApiError('COPILOT_FORBIDDEN');
}

function refuseIfNotAllowed(id: RouteId, session: Session | undefined): void {
  if (allowed('public', id)) return;
  if (!session) throw new ApiError('UNAUTHENTICATED');
  if (!mayCall(session, id)) throw new ApiError('FORBIDDEN');
}

/** Everything else is "no-store" (API 1). A version of the course never changes, and is the same for everybody. */
const KEPT_BY_BROWSER: { readonly [K in RouteId]?: string } = { 'frameworks.get': 'private, max-age=86400' };

function send(res: Answer, { id, output, status }: RouteEntry & { id: RouteId }, answer: unknown): void {
  if (!res.headersSent) res.status(status);
  if ('kind' in output) {
    if (output.kind === 'nothing') res.end();
    else if (output.kind === 'file') res.type(output.type).send(Buffer.from(answer as Uint8Array));
    else res.locals.stream?.end();
    return;
  }
  // The last gate: a field the contract does not name fails here, and never reaches a browser.
  const checked = output.parse(answer);
  const kept = KEPT_BY_BROWSER[id];
  if (kept) res.set('Cache-Control', kept); // Only now: an error must not be kept.
  res.json(checked);
}

function auditOf(audit: Audit, action: RouteId, req: Request, caller: Session | undefined) {
  let answered = false;
  const ofCall: AuditOfCall = {
    async record(what, { session, by = caller } = {}) {
      if (!by) throw new Error(`${action}: the audit log needs to know who did it`);
      const byCopilot = req.get('x-acting') !== undefined;
      const entries = 'target' in what ? [what] : what;
      await audit.record(by, { action, byCopilot }, entries, session ? { session } : {});
      answered = true;
    },
    nothingChanged: () => {
      answered = true;
    },
  };
  return { ofCall, wasAnswered: () => answered };
}

/** Every route of the list, and no other. */
export function createRouter(parts: RouterParts): Router {
  const { handlers, findSession, ownDevice, limiter, confirmations, mustConsent, audit, webOrigin, showMissing } =
    parts;
  const router = Router();
  for (const id of ROUTE_IDS) {
    const route: RouteEntry = ROUTES[id];
    // The list ties each handler to its own shapes. Inside this loop that tie cannot be written down.
    const handler = handlers[id] as ((call: unknown) => Promise<unknown>) | undefined;
    if (!handler && !showMissing) continue;

    const read = express.raw({ type: () => true, limit: maxRequestBytes(id), inflate: false });
    const before = async (req: Request, res: Answer, next: NextFunction) => {
      res.locals.route = id;
      if (!handler) {
        res.status(501).json({ notBuilt: id });
        return;
      }
      const { session, signIn } = (await findSession(req)) ?? {};
      Object.assign(res.locals, { session, signIn });
      isFromOurPages(req, id, webOrigin, signIn);
      await limiter.count(route.limit, ['caller', 'address'], {
        address: addressOf(req),
        userId: callerIn(session),
      });
      // "30 visits a day for each address" (API 8): the guests, and what they begin.
      if (id === 'attempts.start' && session?.guestVisit !== undefined)
        await limiter.count('demo', ['address'], { address: addressOf(req) }, 'visits');
      refuseIfNotAllowed(id, session);
      refuseCopilot(req, id);
      if (route.critical && !req.get('x-confirm')) throw new ApiError('CONFIRMATION_REQUIRED');
      const purpose = NEEDS_CONSENT[id];
      if (purpose && session) await mustConsent(session, purpose);
      next();
    };
    const work = async (req: Request, res: Answer) => {
      const { session, signIn, requestId } = res.locals;
      const params = route.params ? check(route.params, req.params) : undefined;
      const query = check(route.query, req.query);
      const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const body = checkBody(route, bytes);
      if (route.critical) {
        // Every critical route needs someone signed in; the list is tested for it.
        if (!session || !signIn) throw new ApiError('UNAUTHENTICATED');
        await confirmations.use(
          session,
          signIn,
          { route: id, path: req.originalUrl, bytes },
          req.get('x-confirm') ?? '',
        );
      }
      const login = body && typeof body === 'object' && 'login' in body ? String(body.login) : undefined;
      const address = addressOf(req);
      // Someone signed in is known already. They give no login, and their neighbours' mistakes are not theirs.
      const own = async () => (login === undefined ? signIn?.id : ownDevice(req, login));
      const who = {
        address,
        userId: callerIn(session),
        login: login?.toLowerCase(),
        ownDevice: await own(),
      };
      await limiter.count(route.limit, ['login'], who);
      await limiter.tryOut(route.limit, who, async () => {
        const { ofCall, wasAnswered } = auditOf(audit, id, req, session);
        // Asked again: what was sent may have taken seconds to arrive, and the person may have changed their mind.
        const purpose = NEEDS_CONSENT[id];
        if (purpose && session) await mustConsent(session, purpose);
        if ('kind' in route.output && route.output.kind === 'stream')
          res.locals.stream = createStream(res, route.output.events, parts.keepAlive);
        const answer = await handler?.({
          ...{ params, query, body, session, signIn, requestId },
          browser: browserOf(req, res),
          device: deviceOf(req),
          audit: route.audit ? ofCall : undefined,
          stream: res.locals.stream,
        });
        // Every test of a route's success fails here, so a forgotten record cannot go live.
        if (route.audit && !wasAnswered()) throw new Error(`${id} did not write to the audit log`);
        send(res, { ...route, id }, answer);
      });
    };
    router[route.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch'](route.path, before, read, work);
  }
  return router;
}

export const missingRoutes = (handlers: Handlers): RouteId[] => ROUTE_IDS.filter((id) => !(id in handlers));
