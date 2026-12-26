import type { AddressInfo } from 'node:net';
import type { Db, MongoClient } from 'mongodb';
import { inject } from 'vitest';
import { createApp } from '../app.ts';
import type { Audit } from '../data/audit.ts';
import { connectTo, PATIENCE_AT_START } from '../data/connect.ts';
import { createLimiter, memoryCounts } from '../http/limits.ts';
import { createLog } from '../http/log.ts';
import type { Handlers, RouterParts } from '../http/router.ts';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import { createTyped } from './typed.ts';

declare module 'vitest' {
  interface ProvidedContext {
    mongoUri: string;
  }
}

/** What trainees typed in this test file. */
export const typed = createTyped();

/** An empty database of its own. Call `close` at the end. */
export async function testDatabase(): Promise<{ db: Db; client: MongoClient; close: () => Promise<void> }> {
  const client = await connectTo(inject('mongoUri'), PATIENCE_AT_START, { monitorCommands: true }).connect();
  const db = client.db(`test-${newId()}`);
  return {
    db,
    client,
    close: async () => {
      const leaks = await typed.inAuditOf(db);
      await db.dropDatabase();
      await client.close();
      // So every audit entry that any test makes is read, in every test file (S1-07.3).
      if (leaks.length > 0) throw new Error(`The audit log holds what a trainee typed:\n${leaks.join('\n')}`);
    },
  };
}

export const EDGE = 'edge-secret-for-tests-only-32-letters';
export const ORIGIN = 'https://caresim.test';
export const TEST_KEYS = { session: 'session-key', csrf: 'csrf-key', fingerprint: 'fingerprint-key' };
const ANTI_FORGERY = 'for-tests';

type Reply = {
  status: number;
  headers: Map<string, string>;
  cookies: string[];
  text: string;
  json: () => ReturnType<typeof JSON.parse>;
};
export type TestServer = {
  readonly lines: string[];
  readonly address: string;
  call(path: string, sent?: Sent): Promise<Reply>;
  /** The answer as it comes, for whoever reads a stream piece by piece. */
  open(path: string, sent?: Sent & { signal?: AbortSignal }): Promise<Response>;
  close(): Promise<unknown>;
};
/** For tests that are not about the audit log. */
export const noAudit: Audit = { record: async () => undefined };

/** For tests that are not about confirming. Those are in modules/identity/confirmations.test.ts. */
const confirmed = { use: async () => undefined };

type Options = Partial<RouterParts> & { handlers: Handlers };
type Sent = {
  method?: string;
  body?: string;
  /** Beside those of our own pages. An empty one takes one of those away. */
  headers?: Record<string, string>;
  as?: Session | undefined;
};

/** A real server on a free port, and everything it logged. `as` says who is calling, in place of signing in. */
export async function testServer(options: Options): Promise<TestServer> {
  const lines: string[] = [];
  const sessions = new Map<string, Session>();
  const app = createApp({
    limiter: createLimiter(memoryCounts(), memoryCounts(), 'test'),
    findSession: async (req) => {
      const session = sessions.get(req.get('x-test-session') ?? '');
      return session && { session, signIn: { id: session.userId, antiForgery: ANTI_FORGERY, language: 'en' } };
    },
    ownDevice: async () => undefined,
    confirmations: confirmed,
    mustConsent: async () => undefined, // Consents are tested in modules/identity/consents.test.ts.
    audit: noAudit,
    edgeSecret: EDGE,
    webOrigin: ORIGIN,
    showMissing: false,
    log: createLog('debug', { write: (line) => void lines.push(line) }),
    ...options,
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  function open(path: string, { as, headers, ...init }: Sent & { signal?: AbortSignal } = {}): Promise<Response> {
    const key = newId();
    if (as) sessions.set(key, as);
    return fetch(`http://127.0.0.1:${port}${path}`, {
      ...init,
      headers: {
        'x-caresim-edge': EDGE,
        origin: ORIGIN,
        'x-anti-forgery': ANTI_FORGERY,
        ...headers,
        ...(as ? { 'x-test-session': key } : {}),
      },
    });
  }
  return {
    lines,
    address: `http://127.0.0.1:${port}`,
    open,
    async call(path: string, sent: Sent = {}) {
      const { as, headers, ...init } = sent;
      const res = await open(path, sent);
      const text = await res.text();
      const cookies = res.headers.getSetCookie();
      typed.heard(
        { method: init.method ?? 'GET', path, cookie: headers?.cookie ?? '', as, body: init.body },
        { cookies, text },
      );
      return {
        status: res.status,
        headers: new Map(res.headers),
        cookies,
        text,
        json: () => JSON.parse(text),
      };
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
