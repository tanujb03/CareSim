import express, { type ErrorRequestHandler, type Express, type NextFunction, type Request, type Router } from 'express';
import { ApiError, errorAnswer, statusOf, toApiError } from './http/errors.ts';
import type { Log } from './http/log.ts';
import { type Answer, createRouter, type Locals, type RouterParts } from './http/router.ts';
import { newId } from './ids.ts';

type AppParts = RouterParts & { readonly log: Log /** Pages for developers only. */; readonly docs?: Router };

// Only the two kinds of ID a program makes. Anything else could be words, and would end up in the log.
const REQUEST_ID = /^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-7][0-9A-HJKMNP-TV-Z]{25})$/i;

export function createApp({ log, docs, ...parts }: AppParts): Express {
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
  app.use(createRouter(parts));
  app.use(() => {
    throw new ApiError('NOT_FOUND');
  });

  const onError: ErrorRequestHandler<object, unknown, unknown, unknown, Locals> = (error, _req, res, _next) => {
    const refusal = toApiError(error);
    const { requestId } = res.locals;
    if (refusal.code === 'INTERNAL' || refusal.code === 'DB_UNAVAILABLE') log.broke({ requestId }, error);
    // The answer has begun, so all that is left is to cut it off. Express would print the error's own words.
    if (res.headersSent) return void res.destroy();
    res.locals.code = refusal.code;
    if (refusal.retryAfter !== undefined) res.set('Retry-After', String(refusal.retryAfter));
    res.status(statusOf(refusal.code)).json(errorAnswer(refusal, requestId));
  };
  app.use(onError);
  return app;
}
