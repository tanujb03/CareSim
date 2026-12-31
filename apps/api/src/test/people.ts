import { createHash } from 'node:crypto';
import type { CentreRole, RouteId } from '@caresim/contracts';
import { ROUTES } from '@caresim/contracts';
import type { Db, MongoClient } from 'mongodb';
import { createAudit } from '../data/audit.ts';
import { system } from '../data/repository.ts';
import { createHandlers } from '../handlers.ts';
import { memoryCounts, savedCounts } from '../http/limits.ts';
import type { RouterParts } from '../http/router.ts';
import { newId } from '../ids.ts';
import { nameKey } from '../modules/centres/names.ts';
import { signInCodeHash } from '../modules/identity/codes.ts';
import { hashSecret } from '../modules/identity/secrets.ts';
import { createIdentity, type Demo } from '../modules/identity/service.ts';
import { TEST_KEYS, type TestServer, testServer } from './server.ts';

export const PIN = '482915';
/** Long enough for someone with an email. */
export const PASSWORD = 'a very long password';
/** As two real centres, no two in the tests have the same code. */
const centreCode = (centreId: string) =>
  [...centreId.slice(-10)].map((digit) => String.fromCharCode(65 + Number.parseInt(digit, 16))).join('');
const hashes = new Map([PIN, PASSWORD].map((secret) => [secret, hashSecret(secret)]));
let number = 0;

type Given = {
  login?: string;
  name?: string;
  roles?: CentreRole[];
  /** They are invited with it, and have no PIN yet. */
  code?: string;
  until?: Date;
  operator?: boolean;
  secret?: typeof PIN | typeof PASSWORD;
  /** A centre that is there already. Otherwise they get a new one. */
  centreId?: string;
};
type At = { userId: string; centreId: string; membershipId: string; roles: CentreRole[]; status?: string };

/** A real server with real signing in. */
export async function signInServer(
  { db, client }: { db: Db; client: MongoClient },
  { demo, ...more }: Partial<RouterParts> & { demo?: Demo } = {},
) {
  const counts = { short: memoryCounts(), long: savedCounts(system(db, 'limits')) };
  const identity = createIdentity({ client, db, keys: TEST_KEYS, counts, demo });
  const { findSession, ownDevice, confirmations, consents } = identity;
  const mustConsent = consents.mustHave;
  const parts = { findSession, ownDevice, confirmations, mustConsent, audit: createAudit(db) };
  const server = await testServer({ handlers: createHandlers({ client, db, identity }), ...parts, ...more });

  /** Someone who works in one centre. With a code they are invited, and otherwise they have the PIN above. */
  async function person({
    login,
    name = 'आशा पवार',
    roles = ['trainee'],
    code,
    until,
    operator,
    secret = PIN,
    ...more
  }: Given = {}) {
    const [userId, centreId, membershipId] = [newId(), more.centreId ?? newId(), newId()];
    const who = { userId, centreId, membershipId, login: login ?? `SHAKTI-${String(++number).padStart(4, '0')}` };
    await system(db, 'users').insertOne({
      ...{ _id: userId, login: who.login, name },
      ...(operator ? { operator } : {}),
      ...(code ? {} : { secretHash: (await hashes.get(secret)) ?? '' }),
    });
    if (!operator) await joins({ ...who, roles, status: code ? 'invited' : 'active' }, name);
    if (code) await giveCode(who, code, { until });
    return who;
  }

  async function joins({ userId, centreId, membershipId, roles, status = 'active' }: At, name = 'आशा पवार') {
    const centre = { name: `Centre ${centreId.slice(-4)}`, code: centreCode(centreId), rev: 0, lastNumber: 5000 };
    const settings = { languages: ['en', 'mr'], keepMonths: 12, trainersPublishDirectly: false, independentLimit: 3 };
    const [centres, memberships] = [
      db.collection<{ _id: string }>('centres'),
      db.collection<{ _id: string }>('memberships'),
    ];
    await centres.updateOne({ _id: centreId }, { $setOnInsert: { ...centre, ...settings } }, { upsert: true });
    const user = await system(db, 'users').findOne({ _id: userId });
    const membership = { _id: membershipId, centreId, userId, roles, status, rev: 0, name, nameKey: nameKey(name) };
    await memberships.insertOne({ ...membership, ...{ login: user?.login, changedBy: userId, changedAt: new Date() } });
  }

  /** A code of our own choice, in place of the random one that a centre gives. */
  async function giveCode(
    who: { userId: string; membershipId: string; login: string; centreId?: string },
    code: string,
    { until = new Date(Date.now() + 3_600_000), resets = false }: { until?: Date | undefined; resets?: boolean } = {},
  ) {
    const { userId, membershipId, login, centreId = '' } = who;
    const saved = { hash: signInCodeHash(TEST_KEYS.fingerprint, login, code), until, resets };
    await db.collection<{ _id: string }>('memberships').updateOne({ _id: membershipId }, { $set: { code: saved } });
    if (resets)
      await system(db, 'users').updateOne(
        { _id: userId },
        { $set: { secretEndedAt: new Date(), secretEndedBy: centreId } },
      );
  }
  return { server, identity, person, joins, giveCode };
}

export type Phone = ReturnType<typeof newPhone>;

/** A browser: it keeps its cookies, and sends the anti-forgery value it was last given. */
export function newPhone(server: TestServer, own: Record<string, string> = {}) {
  const jar = new Map<string, string>();
  const headers: Record<string, string> = {
    'x-anti-forgery': '',
    'user-agent': 'Android 14 Chrome/140 Safari',
    ...own,
  };
  async function call(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    const res = await server.call(`/api/v1${path}`, {
      method,
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
      headers: { ...headers, cookie, ...extra },
    });
    for (const line of res.cookies) {
      const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      if (value) jar.set(name, value);
      else jar.delete(name);
    }
    // A stream is no JSON. Those tests read `text`.
    const answer = res.text && !res.headers.get('content-type')?.includes('event-stream') ? res.json() : undefined;
    if (answer?.antiForgery) headers['x-anti-forgery'] = answer.antiForgery;
    return { ...res, answer };
  }
  return {
    jar,
    call,
    get: (path: string) => call('GET', path),
    post: (path: string, body?: unknown, extra?: Record<string, string>) => call('POST', path, body, extra),
    signIn: (login: string, secret = PIN, more = {}) => call('POST', '/auth/sign-in', { login, secret, ...more }),
    activate: (login: string, code: string, newSecret = PIN) =>
      call('POST', '/auth/activate', { login, code, newSecret, adultConfirmed: true }),
    /** As the page does it: a person presses the button, and the code goes with these exact contents. */
    async confirmed(route: RouteId, id: string, body?: unknown, extra: Record<string, string> = {}, n = 1) {
      const path = ROUTES[route].path.replace('/api/v1', '').replace(/:\w+/, id).replace(':n', String(n));
      const contents = body === undefined ? undefined : JSON.stringify(body);
      const bodyHash = createHash('sha256')
        .update(contents ?? '')
        .digest('hex');
      const { answer } = await call('POST', '/confirmations', { route, path: `/api/v1${path}`, bodyHash });
      return call(ROUTES[route].method, path, contents, { ...extra, 'x-confirm': answer.code });
    },
  };
}
