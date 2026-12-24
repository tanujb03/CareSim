import {
  type Activate,
  type ChangeSecret,
  isEasyPin,
  type Me,
  ROUTE_IDS,
  type Settings,
  type SignIn as SignInInput,
  type SwitchMembership,
  secretFor,
} from '@caresim/contracts';
import { LANGUAGES } from '@caresim/lang';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import type { z } from 'zod';
import { now } from '../../clock.ts';
import type { SessionDoc, UserDoc } from '../../data/collections.ts';
import { type OwnMembership, ownMemberships } from '../../data/own-memberships.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { type Browser, deviceOf, sessionTokenOf } from '../../http/browser.ts';
import { ApiError } from '../../http/errors.ts';
import { type AuditOfCall, mayCall } from '../../http/router.ts';
import type { FindSession, OwnDevice, Session, SignIn } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { keyed, newToken } from '../../keyed.ts';
import type { CountStore } from '../../http/limits.ts';
import { createLocks } from './locks.ts';
import { identityRepo } from './repo.ts';
import { hashSecret, isSecret } from './secrets.ts';
import { FIRST_SETTINGS } from './settings.ts';

const HOUR = 3_600_000;
const SHORT = 12 * HOUR; // API 2.1: staff, and a shared phone.
const LONG = 30 * 24 * HOUR; // API 2.1: a trainee's own phone.
/** "Last seen" is saved at most this often, so that reading a page does not write each time. */
const SEEN_EVERY = 5 * 60_000;

export type Keys = { readonly session: string; readonly csrf: string; readonly fingerprint: string };
export type IdentityParts = {
  readonly client: MongoClient;
  readonly db: Db;
  readonly keys: Keys;
  /** Where wrong tries are counted: minutes in `short`, a day in `long`. */
  readonly counts: { readonly short: CountStore; readonly long: CountStore };
};
export type Identity = ReturnType<typeof createIdentity>;

/** An email is the same in capital and small letters. Everything that saves or looks up a login uses this. */
export const oneLogin = (login: string): string => (login.includes('@') ? login.toLowerCase() : login);

function newSecretProblem(field: 'newSecret' | 'next', login: string, secret: string): void {
  const problem = (text: string) =>
    new ApiError('VALIDATION_FAILED', { details: { fields: [{ field, problem: text }] } });
  const read = secretFor(login).safeParse(secret);
  if (!read.success) throw problem(read.error.issues[0]?.message ?? 'Invalid');
  if (!login.includes('@') && isEasyPin(secret)) throw problem('too_easy'); // Decisions B-30.
}

export function createIdentity({ client, db, keys, counts }: IdentityParts) {
  const repo = identityRepo(db);
  const locks = createLocks({ ...counts, key: keys.session });
  const memberships = ownMemberships(db);
  const notifications = scoped(db, 'notifications');
  const scopes = createScopes(db);
  const tokenHash = (token: string) => keyed(keys.session, 'session', token);
  const deviceHash = (device: string) => keyed(keys.session, 'device', device);
  const antiForgeryOf = (token: string) => keyed(keys.csrf, 'anti-forgery', token);

  const isTrainee = (own: readonly OwnMembership[], { operator, login }: UserDoc) =>
    !operator && !login.includes('@') && own.every(({ roles }) => roles.every((role) => role === 'trainee'));

  function sessionFrom(user: UserDoc, own: readonly OwnMembership[], membershipId?: string): Session {
    const active = own.find(({ _id }) => _id === membershipId);
    return {
      userId: user._id,
      ...(active ? { centreId: active.centreId } : {}),
      roles: [...(active?.roles ?? []), ...(user.operator ? (['operator'] as const) : [])],
    };
  }

  async function meOf(user: UserDoc, own: readonly OwnMembership[], signedIn: SessionDoc, antiForgery: string) {
    const session = sessionFrom(user, own, signedIn.membershipId);
    const [names, unread] = await Promise.all([
      memberships.namesOfCentres(own),
      notifications.count(scopes.self(session), { read: false }),
    ]);
    const shown = own.map(({ _id, centreId, roles }) => ({ id: _id, centre: names.get(centreId) ?? '', roles }));
    const active = shown.find(({ id }) => id === signedIn.membershipId);
    return {
      id: user._id,
      name: user.name,
      kind: 'person',
      memberships: shown,
      ...(active ? { active } : {}),
      settings: { ...FIRST_SETTINGS, ...user.settings },
      allowed: ROUTE_IDS.filter((id) => mayCall(session, id)),
      needsConsent: [], // Consents are S1-07.
      antiForgery,
      unread,
      sharedPhone: signedIn.sharedPhone,
    } satisfies Me;
  }

  /** The person signed in now. Someone removed in the meantime is not signed in any more. */
  async function meNow({ userId }: Session, { id, antiForgery }: SignIn): Promise<Me> {
    const [user, own, signedIn] = await Promise.all([
      repo.user(userId),
      memberships.of(userId),
      repo.session(userId, id),
    ]);
    if (!user || !signedIn) throw new ApiError('UNAUTHENTICATED');
    return meOf(user, own, signedIn, antiForgery);
  }

  /** Everything that happens once a secret or a code was right, all of it or nothing. */
  async function letIn(
    { browser, sharedPhone = false }: { browser: Browser; sharedPhone?: boolean | undefined },
    audit: AuditOfCall,
    check: (device: string, session: ClientSession) => Promise<UserDoc>,
  ): Promise<Me> {
    const [device, token] = [deviceHash(browser.recognise()), newToken()];
    const { user, own, signedIn } = await together(client, async (session) => {
      const user = await check(device, session);
      const own = await memberships.of(user._id, session);
      const lasts = isTrainee(own, user) && !sharedPhone ? LONG : SHORT;
      const signedIn: SessionDoc = {
        _id: newId(),
        tokenHash: tokenHash(token),
        userId: user._id,
        ...(own[0] ? { membershipId: own[0]._id } : {}),
        device: browser.name,
        sharedPhone,
        createdAt: now(),
        lastSeenAt: now(),
        expiresAt: new Date(now().getTime() + lasts),
      };
      // One browser, one session: whoever was signed in here is signed out.
      if (browser.sessionToken) await repo.endByToken(tokenHash(browser.sessionToken), { session });
      await repo.addSession(signedIn, { session });
      const target = { kind: 'user', id: user._id };
      await audit.record({ target }, { session, by: sessionFrom(user, own, signedIn.membershipId) });
      return { user, own, signedIn };
    });
    const me = await meOf(user, own, signedIn, antiForgeryOf(token));
    browser.keepSession(token, signedIn.expiresAt);
    return me;
  }

  const findSession: FindSession = async (req) => {
    const token = sessionTokenOf(req);
    const signedIn = token && (await repo.sessionByToken(tokenHash(token)));
    if (!signedIn) return undefined;
    const [user, own] = await Promise.all([repo.user(signedIn.userId), memberships.of(signedIn.userId)]);
    if (!user) return undefined;
    const time = now().getTime();
    // A trainee who became a trainer has a staff account from that moment, and so a short session.
    if (!isTrainee(own, user) && time >= signedIn.createdAt.getTime() + SHORT) return undefined;
    if (time >= signedIn.lastSeenAt.getTime() + SEEN_EVERY) await repo.seen(signedIn._id);
    return {
      session: sessionFrom(user, own, signedIn.membershipId),
      signIn: { id: signedIn._id, antiForgery: antiForgeryOf(token) },
    };
  };

  /** Only a device that has signed in to this login before. */
  const ownDevice: OwnDevice = async (req, given) => {
    const device = deviceOf(req);
    const hash = device && deviceHash(device);
    return hash && (await repo.isKnown(oneLogin(given), hash)) ? hash : undefined;
  };

  return {
    findSession,
    ownDevice,
    meNow,
    /** For S1-06, which makes the codes: what of a code is saved. */
    codeHash: (login: string, code: string) => keyed(keys.fingerprint, 'sign-in code', oneLogin(login), code),

    async signIn(input: z.infer<typeof SignInInput>, browser: Browser, audit: AuditOfCall): Promise<Me> {
      const { secret, sharedPhone } = input;
      const login = oneLogin(input.login);
      const device = deviceHash(browser.recognise());
      const isKnown = await repo.isKnown(login, device);
      return locks.guard({ login, device, isKnown }, async () => {
        const user = await repo.userByLogin(login);
        const isRight = await isSecret(user?.secretHash, secret);
        if (!user || !isRight) throw new ApiError('BAD_CREDENTIALS');
        return letIn({ browser, sharedPhone }, audit, async (_, session) => {
          if (!(await repo.remember(user, device, { session }))) throw new ApiError('BAD_CREDENTIALS');
          return user;
        });
      });
    },

    async activate(input: z.infer<typeof Activate>, browser: Browser, audit: AuditOfCall) {
      const { code, newSecret, sharedPhone } = input;
      const login = oneLogin(input.login);
      newSecretProblem('newSecret', login, newSecret);
      // Before the code is looked at, so that a wrong ID and a wrong code take the same time.
      const secretHash = await hashSecret(newSecret);
      const codeHash = keyed(keys.fingerprint, 'sign-in code', login, code);
      const me = await letIn({ browser, sharedPhone }, audit, async (device, session) => {
        const user = await repo.useCode(login, codeHash, secretHash, device, { session });
        if (!user) throw new ApiError('CODE_INVALID');
        await repo.endAll(user._id, { session });
        await memberships.accept(user._id, session);
        return user;
      });
      await locks.open(login);
      return me;
    },

    async signOut({ userId }: Session, { id }: SignIn, browser: Browser): Promise<undefined> {
      await repo.end(userId, id);
      browser.dropSession();
    },

    async update(
      session: Session,
      signIn: SignIn,
      changes: { readonly [K in keyof Settings]?: Settings[K] | undefined },
    ): Promise<Me> {
      const { language } = changes;
      if (language !== undefined && !LANGUAGES.some((ready) => ready === language))
        throw new ApiError('LANGUAGE_NOT_READY');
      await repo.saveSettings(session.userId, changes);
      return meNow(session, signIn);
    },

    async switchTo(session: Session, signIn: SignIn, to: z.infer<typeof SwitchMembership>): Promise<Me> {
      // Only a guest chooses a role, and guests are S3-11.
      if ('role' in to) throw new ApiError('FORBIDDEN');
      const own = await memberships.of(session.userId);
      if (!own.some(({ _id }) => _id === to.membershipId)) throw new ApiError('NOT_FOUND');
      await repo.activate(signIn.id, to.membershipId);
      return meNow(session, signIn);
    },

    async changeSecret(
      { userId }: Session,
      signIn: SignIn,
      { current, next }: z.infer<typeof ChangeSecret>,
      browser: Browser,
      audit: AuditOfCall,
    ): Promise<undefined> {
      const user = await repo.user(userId);
      if (!user) throw new ApiError('UNAUTHENTICATED');
      newSecretProblem('next', user.login, next);
      const { login, secretHash } = user;
      const device = deviceHash(browser.recognise());
      // Someone who found the phone unlocked is held by the same count as at the door.
      await locks
        .guard({ login, device, isKnown: true }, async () => {
          if (!(await isSecret(secretHash, current))) throw new ApiError('BAD_CREDENTIALS');
        })
        .catch((error: unknown) => {
          if (!(error instanceof ApiError) || error.code !== 'SIGN_IN_LOCKED') throw error;
          // The contract does not name the lock for this route, so it is said in a common word.
          const { retryAfter } = error;
          throw new ApiError('RATE_LIMITED', retryAfter === undefined ? {} : { retryAfter });
        });
      if (secretHash === undefined) throw new ApiError('BAD_CREDENTIALS');
      const nextHash = await hashSecret(next);
      await together(client, async (session) => {
        if (!(await repo.changeSecret(userId, secretHash, nextHash, device, { session })))
          throw new ApiError('BAD_CREDENTIALS');
        await repo.endAll(userId, { session, but: signIn.id });
        await audit.record({ target: { kind: 'user', id: userId } }, { session });
      });
    },

    async sessions({ userId }: Session, signIn: SignIn) {
      const items = (await repo.sessionsOf(userId)).map(({ _id, device, lastSeenAt }) => ({
        id: _id,
        device,
        lastSeen: lastSeenAt.toISOString(),
        current: _id === signIn.id,
      }));
      return { items };
    },

    async endSession(
      { userId }: Session,
      signIn: SignIn,
      id: string,
      browser: Browser,
      audit: AuditOfCall,
    ): Promise<undefined> {
      await together(client, async (session) => {
        if (!(await repo.end(userId, id, { session }))) throw new ApiError('NOT_FOUND');
        await audit.record({ target: { kind: 'session', id } }, { session });
      });
      if (id === signIn.id) browser.dropSession();
    },
  };
}
