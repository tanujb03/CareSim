import type { Role } from '@caresim/contracts';
import type { Db, MongoClient } from 'mongodb';
import { createAudit } from '../data/audit.ts';
import { system } from '../data/repository.ts';
import { createHandlers } from '../handlers.ts';
import { memoryCounts, savedCounts } from '../http/limits.ts';
import type { RouterParts } from '../http/router.ts';
import { newId } from '../ids.ts';
import { hashSecret } from '../modules/identity/secrets.ts';
import { createIdentity } from '../modules/identity/service.ts';
import { TEST_KEYS, type TestServer, testServer } from './server.ts';

export const PIN = '482915';
const pinHash = hashSecret(PIN);
let number = 0;

type Given = { login?: string; name?: string; roles?: Role[]; code?: string; until?: Date; operator?: boolean };

/** A real server with real signing in. */
export async function signInServer({ db, client }: { db: Db; client: MongoClient }, more: Partial<RouterParts> = {}) {
  const counts = { short: memoryCounts(), long: savedCounts(system(db, 'limits')) };
  const identity = createIdentity({ client, db, keys: TEST_KEYS, counts });
  const { findSession, ownDevice, confirmations } = identity;
  const parts = { findSession, ownDevice, confirmations, audit: createAudit(db) };
  const server = await testServer({ handlers: createHandlers({ db, identity }), ...parts, ...more });

  /** Someone who works in one new centre. With a code they are invited, and otherwise they have the PIN above. */
  async function person({ login, name = 'आशा पवार', roles = ['trainee'], code, until, operator }: Given = {}) {
    const [userId, centreId, membershipId] = [newId(), newId(), newId()];
    const id = login ?? `SHAKTI-${String(++number).padStart(4, '0')}`;
    await system(db, 'users').insertOne({
      _id: userId,
      login: id,
      name,
      ...(operator ? { operator } : {}),
      ...(code
        ? { code: { hash: identity.codeHash(id, code), until: until ?? new Date(Date.now() + 3_600_000) } }
        : { secretHash: await pinHash }),
    });
    if (!operator) await joins({ userId, centreId, membershipId, roles, status: code ? 'invited' : 'active' });
    return { userId, centreId, membershipId, login: id };
  }

  async function joins(at: { userId: string; centreId: string; membershipId: string; roles: Role[]; status?: string }) {
    const { userId, centreId, membershipId, roles, status = 'active' } = at;
    const centre = { _id: centreId, name: `Centre ${centreId.slice(-4)}`, rev: 0 };
    await db.collection<{ _id: string }>('centres').insertOne(centre);
    const membership = { _id: membershipId, centreId, userId, roles, status };
    await db.collection<{ _id: string }>('memberships').insertOne(membership);
  }
  return { server, identity, person, joins };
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
    const answer = res.text ? res.json() : undefined;
    if (answer?.antiForgery) headers['x-anti-forgery'] = answer.antiForgery;
    return { ...res, answer };
  }
  return {
    jar,
    call,
    get: (path: string) => call('GET', path),
    post: (path: string, body?: unknown, extra?: Record<string, string>) => call('POST', path, body, extra),
    signIn: (login: string, secret = PIN, more = {}) => call('POST', '/auth/sign-in', { login, secret, ...more }),
  };
}
