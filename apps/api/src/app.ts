import { ROUTES } from '@caresim/contracts';
import express, { type ErrorRequestHandler, type Express, type NextFunction, type Request, type Router } from 'express';
import { ApiError, errorAnswer, statusOf, toApiError } from './http/errors.ts';
import type { Log } from './http/log.ts';
import { type Answer, createRouter, type Locals, type RouterParts } from './http/router.ts';
import { newId } from './ids.ts';
import { same } from './keyed.ts';

type AppParts = RouterParts & {
  readonly log: Log;
  /** Shared with our web app only (SDD 17.1). */
  readonly edgeSecret: string;
  /** Pages for developers only. */
  readonly docs?: Router;
};

// Render asks these itself, without passing through the web app.
const OPEN_PATHS: readonly string[] = [ROUTES['health.live'].path, ROUTES['health.ready'].path];

// Only the two kinds of ID a program makes. Anything else could be words, and would end up in the log.
const REQUEST_ID = /^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-7][0-9A-HJKMNP-TV-Z]{25})$/i;

export function createApp({ log, docs, edgeSecret, ...parts }: AppParts): Express {
  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');

  app.use((req: Request, res: Answer, next: NextFunction) => {
    const start = performance.now();
    const sent = req.get('x-request-id');
    const requestId = sent && REQUEST_ID.test(sent) ? sent : newId();
    res.locals.requestId = requestId;
    res.set({ 'X-Request-Id': requestId, 'Cache-Control': 'no-store' });
    res.on('close', () =>
      log.finished({
        requestId,
        route: res.locals.route ?? 'none',
        roles: res.locals.session?.roles ?? [],
        ms: Math.round(performance.now() - start),
        status: res.statusCode,
        code: res.locals.code,
        ...(res.writableFinished ? {} : { cutOff: true }),
      }),
    );
    next();
  });

  if (docs) app.use(docs);
  // Before everything else, so that someone who skips the web app learns nothing, not even which addresses exist.
  app.use((req: Request, _res: Answer, next: NextFunction) => {
    if (OPEN_PATHS.includes(req.path) || same(req.get('x-caresim-edge') ?? '', edgeSecret)) return next();
    throw new ApiError('EDGE_REQUIRED');
  });
  app.use(createRouter(parts));
  app.use(() => {
    throw new ApiError('NOT_FOUND');
  });

  const onError: ErrorRequestHandler<object, unknown, unknown, unknown, Locals> = async (error, _req, res, _next) => {
    const refusal = toApiError(error);
    const { requestId } = res.locals;
    if (refusal.code === 'INTERNAL' || refusal.code === 'DB_UNAVAILABLE') log.broke({ requestId }, error);
    const { stream } = res.locals;
    // The answer has begun, so all that is left is to cut it off. Express would print the error's own words.
    if (res.headersSent && !stream) return void res.destroy();
    res.locals.code = refusal.code;
    // Before signing in nobody has told us a language.
    const answer = await errorAnswer(refusal, requestId, res.locals.signIn?.language ?? 'en');
    // In a stream that has begun, an error is an event (API 5).
    if (res.headersSent) return stream?.fail(answer);
    if (refusal.retryAfter !== undefined) res.set('Retry-After', String(refusal.retryAfter));
    res.status(statusOf(refusal.code)).json(answer);
  };
  app.use(onError);
  return app;
}
