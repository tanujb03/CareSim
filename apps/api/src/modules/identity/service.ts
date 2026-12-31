import {
  type Activate,
  type ChangeSecret,
  isEasyPin,
  type Me,
  ROUTE_IDS,
  type Role,
  type Settings,
  type SignIn as SignInInput,
  type SwitchMembership,
  secretFor,
} from '@caresim/contracts';
import { type Language, READY_LANGUAGES } from '@caresim/lang';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import type { z } from 'zod';
import { now } from '../../clock.ts';
import type { GuestRole, MembershipDoc, SessionDoc, SignInCode, UserDoc } from '../../data/collections.ts';
import { type OwnMembership, ownMemberships } from '../../data/own-memberships.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { type Browser, deviceOf, sessionTokenOf } from '../../http/browser.ts';
import { ApiError, wrongField } from '../../http/errors.ts';
import { type CountStore, secondsUntil } from '../../http/limits.ts';
import { type AuditOfCall, mayCall } from '../../http/router.ts';
import type { FindSession, OwnDevice, Session, SignIn } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { keyed, newToken } from '../../keyed.ts';
import { isEmail, newSignInCode, oneLogin, signInCodeHash } from './codes.ts';
import { createConfirmations } from './confirmations.ts';
import { createConsents } from './consents.ts';
import { createLocks } from './locks.ts';
import { identityRepo } from './repo.ts';
import { hashSecret, isSecret } from './secrets.ts';
import { FIRST_SETTINGS } from './settings.ts';

const HOUR = 3_600_000;
const SHORT = 12 * HOUR; // API 2.1: staff, and a shared phone.
const LONG = 30 * 24 * HOUR; // API 2.1: a trainee's own phone.
const GUEST = 2 * HOUR; // API 2.1.
const CODE_LASTS = 7 * 24 * HOUR; // Screens Activate and NewCode.
/** "Last seen" is saved at most this often, so that reading a page does not write each time. */
const SEEN_EVERY = 5 * 60_000;

export type Keys = { readonly session: string; readonly csrf: string; readonly fingerprint: string };
export type IdentityParts = {
  readonly client: MongoClient;
  readonly db: Db;
  readonly keys: Keys;
  /** Where wrong tries are counted: minutes in `short`, a day in `long`. */
  readonly counts: { readonly short: CountStore; readonly long: CountStore };
  /** Missing: this server lets no guests in. */
  readonly demo?: Demo | undefined;
};
/** The public demo (SDD 17.1). Its people, and what a guest finds there, are for `platform`. */
export type Demo = {
  /** Visits of guests in a day, for everybody together. Each may use an AI. */
  readonly dailyLimit: number;
  /** Mr. Joshi's scenario in the demo centre. */
  readonly scenarioId: string;
  readonly personOf: (role: GuestRole) => { readonly userId: string; readonly membershipId: string };
  /** Makes what there is to look at, for this guest alone. The work first, and then the saving. */
  readonly thingsFor: (guest: Session) => Promise<(session: ClientSession) => Promise<void>>;
  /** Everything of the guest is deleted then, also if the server slept. */
  readonly endAt: (guestVisit: string, until: Date, session: ClientSession) => Promise<void>;
};
/** That one guest may begin. Nobody needs more in two hours. */
const MOST_VISITS = 10;
/** Guests in a day. Looking around uses no AI, so this has nothing to do with the limit of visits. */
const MOST_GUESTS = 300;
const GUEST_ROLES: readonly GuestRole[] = ['trainee', 'trainer', 'reviewer', 'manager'];

export type Identity = ReturnType<typeof createIdentity>;

function newSecretProblem(field: 'newSecret' | 'next', login: string, secret: string): void {
  const read = secretFor(login).safeParse(secret);
  if (!read.success) throw wrongField(field, read.error.issues[0]?.message ?? 'Invalid');
  if (!isEmail(login) && isEasyPin(secret)) throw wrongField(field, 'too_easy'); // Decisions B-30.
}

/** For a route whose contract does not name the lock: it is said in a common word. */
function inCommonWords(error: unknown): never {
  if (!(error instanceof ApiError) || error.code !== 'SIGN_IN_LOCKED') throw error;
  const { retryAfter } = error;
  throw new ApiError('RATE_LIMITED', retryAfter === undefined ? {} : { retryAfter });
}

export function createIdentity({ client, db, keys, counts, demo }: IdentityParts) {
  const repo = identityRepo(db);
  const confirmations = createConfirmations(db, keys.fingerprint);
  const locks = createLocks({ ...counts, key: keys.session });
  const memberships = ownMemberships(db);
  const notifications = scoped(db, 'notifications');
  const scopes = createScopes(db);
  /** The language a person reads. English, if they never chose, or if their choice is not ready. */
  const languageIn = (of: Pick<UserDoc, 'settings'> | undefined): Language => {
    const { language } = { ...FIRST_SETTINGS, ...of?.settings };
    return READY_LANGUAGES.find((ready) => ready === language) ?? 'en';
  };
  /** A guest has settings of their own, and never those of the person whom they are for now (INV-22). */
  const languageOf = async ({ userId, guestVisit }: Session) =>
    languageIn((guestVisit === undefined ? await repo.user(userId) : await repo.guest(guestVisit)) ?? undefined);
  const consents = createConsents({
    ...{ client, db, languageOf },
    inTurn: (caller, session) => repo.consentTurn(caller, { session }),
  });
  const tokenHash = (token: string) => keyed(keys.session, 'session', token);
  const deviceHash = (device: string) => keyed(keys.session, 'device', device);
  const antiForgeryOf = (token: string) => keyed(keys.csrf, 'anti-forgery', token);

  /**
   * Somebody who is signed in shows again that it is them. Counted for this sign-in, and not for the device: whoever
   * holds an unlocked phone can delete its cookies.
   */
  const prove = ({ login, secretHash }: UserDoc, signIn: SignIn, secret: string): Promise<void> =>
    locks.guard({ login, device: signIn.id, isKnown: true }, async () => {
      if (!(await isSecret(secretHash, secret))) throw new ApiError('BAD_CREDENTIALS');
    });

  const isTrainee = (own: readonly OwnMembership[], { operator, login }: UserDoc) =>
    !operator && !isEmail(login) && own.every(({ roles }) => roles.every((role) => role === 'trainee'));

  type OfSignIn = Pick<SessionDoc, '_id' | 'membershipId' | 'guest'>;
  function sessionFrom(user: UserDoc, own: readonly OwnMembership[], signedIn: OfSignIn): Session {
    const { membershipId, guest } = signedIn;
    const active = own.find(({ _id }) => _id === membershipId);
    if (guest) {
      const at = active ? { centreId: active.centreId } : {};
      return { userId: user._id, ...at, roles: [guest.role], guestVisit: signedIn._id };
    }
    return {
      userId: user._id,
      ...(active ? { centreId: active.centreId } : {}),
      roles: [...(active?.roles ?? []), ...(user.operator ? (['operator'] as const) : [])],
    };
  }

  async function meOf(user: UserDoc, own: readonly OwnMembership[], signedIn: SessionDoc, antiForgery: string) {
    const session = sessionFrom(user, own, signedIn);
    const { guest } = signedIn;
    const [names, needsConsent, unread] = await Promise.all([
      memberships.namesOfCentres(own),
      consents.missing(session),
      notifications.count(scopes.self(session), { read: false }),
    ]);
    const shown = own.map(({ _id, centreId, roles }) => ({ id: _id, centre: names.get(centreId) ?? '', roles }));
    const active = shown.find(({ id }) => id === signedIn.membershipId);
    return {
      id: user._id,
      name: user.name,
      kind: guest ? 'guest' : 'person',
      memberships: shown,
      ...(active ? { active } : {}),
      settings: { ...FIRST_SETTINGS, ...(guest ?? user).settings },
      allowed: ROUTE_IDS.filter((id) => mayCall(session, id)),
      needsConsent,
      antiForgery,
      unread,
      sharedPhone: signedIn.sharedPhone,
      ...(guest ? {} : { secret: isEmail(user.login) ? 'password' : 'pin' }),
      ...(guest && demo ? { demoScenarioId: demo.scenarioId } : {}),
    } satisfies Me;
  }

  /** The person signed in now. Someone removed in the meantime is not signed in any more. */
  async function meNow({ userId }: Session, { id, antiForgery }: Omit<SignIn, 'language'>): Promise<Me> {
    const [user, own, signedIn] = await Promise.all([
      repo.user(userId),
      memberships.of(userId),
      repo.session(userId, id),
    ]);
    if (!user || !signedIn) throw new ApiError('UNAUTHENTICATED');
    return meOf(user, own, signedIn, antiForgery);
  }

  /**
   * Everything that happens once a secret or a code was right, all of it or nothing. `check` gives the person, and
   * the membership to start in if it is not simply their first.
   */
  async function letIn(
    { browser, sharedPhone = false }: { browser: Browser; sharedPhone?: boolean | undefined },
    audit: AuditOfCall,
    check: (device: string, session: ClientSession) => Promise<{ user: UserDoc; startIn?: string }>,
  ): Promise<Me> {
    const [device, token] = [deviceHash(browser.recognise()), newToken()];
    const { user, own, signedIn } = await together(client, async (session) => {
      const { user, startIn } = await check(device, session);
      const own = await memberships.of(user._id, session);
      const membershipId = startIn ?? own[0]?._id;
      const lasts = isTrainee(own, user) && !sharedPhone ? LONG : SHORT;
      const signedIn: SessionDoc = {
        _id: newId(),
        tokenHash: tokenHash(token),
        userId: user._id,
        ...(membershipId === undefined ? {} : { membershipId }),
        device: browser.name,
        deviceHash: device,
        sharedPhone,
        createdAt: now(),
        lastSeenAt: now(),
        expiresAt: new Date(now().getTime() + lasts),
      };
      // One browser, one session: whoever was signed in here is signed out.
      await repo.endIn(device, { session });
      await repo.addSession(signedIn, { session });
      if (membershipId !== undefined) await memberships.seen(membershipId, session);
      const target = { kind: 'user', id: user._id };
      await audit.record({ target }, { session, by: sessionFrom(user, own, signedIn) });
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
    if (!signedIn.guest && !isTrainee(own, user) && time >= signedIn.createdAt.getTime() + SHORT) return undefined;
    const session = sessionFrom(user, own, signedIn);
    if (time >= signedIn.lastSeenAt.getTime() + SEEN_EVERY) {
      await repo.seen(signedIn._id);
      // The people of the demo are not seen when a guest is.
      if (session.centreId !== undefined && signedIn.membershipId && !signedIn.guest)
        await memberships.seen(signedIn.membershipId);
    }
    return {
      session,
      signIn: { id: signedIn._id, antiForgery: antiForgeryOf(token), language: languageIn(signedIn.guest ?? user) },
    };
  };

  /** Only a device that has signed in to this login before. */
  const ownDevice: OwnDevice = async (req, given) => {
    const device = deviceOf(req);
    const hash = device && deviceHash(device);
    return hash && (await repo.isKnown(oneLogin(given), hash)) ? hash : undefined;
  };

  /** The daily total of the demo, for everybody together (API 8). Then the page goes on without us. */
  async function countDemo(what: 'guests' | 'visits', most: number): Promise<void> {
    const { count, until } = await counts.long.add('demo/everybody', what, (24 * HOUR) / 1000);
    if (count > most) throw new ApiError('DEMO_LIMIT', { retryAfter: secondsUntil(until) });
  }

  /** Before a guest begins a visit, of whatever kind. One visitor alone cannot use up the day of the others. */
  async function countVisit({ guestVisit = '' }: Session): Promise<void> {
    if (!demo || !(await repo.takeVisit(guestVisit, MOST_VISITS))) throw new ApiError('DEMO_LIMIT');
    await countDemo('visits', demo.dailyLimit);
  }

  /** From now on this guest is somebody else of the demo centre (INV-22: all they make stays theirs). */
  async function become(caller: Session, signIn: SignIn, asked: Role): Promise<Me> {
    const role = GUEST_ROLES.find((one) => one === asked);
    // A person has the roles that their centre gave them.
    if (!demo || caller.guestVisit === undefined || role === undefined) throw new ApiError('FORBIDDEN');
    if (!(await repo.guest(caller.guestVisit))?.hasOwnThings) {
      const save = await demo.thingsFor(caller);
      await together(client, async (session) => {
        if (await repo.takeOwnThings(signIn.id, { session })) await save(session);
      });
    }
    const { userId, membershipId } = demo.personOf(role);
    await repo.become(signIn.id, role, { userId, membershipId });
    return meNow({ ...caller, userId }, signIn);
  }

  return {
    findSession,
    countVisit,
    ownDevice,
    confirmations,
    consents,
    languageOf,
    meNow,
    /**
     * The key of an attempt's active device (SDD 9.3). It can be worked out again only with the server's own key, so
     * the same request sent twice gets the same one, and the database alone never gives it away.
     */
    attemptKey: (attemptId: string, no: number, chance: string): string =>
      keyed(keys.fingerprint, 'attempt-device', attemptId, String(no), chance),
    /** The PIN or password again, before a visit moves to another device (SDD 9.3). */
    async proveSecret({ userId }: Session, signIn: SignIn, secret: string): Promise<void> {
      const user = await repo.user(userId);
      if (!user) throw new ApiError('UNAUTHENTICATED');
      await prove(user, signIn, secret);
    },
    /** A new one-time code for one login: the code itself, to be shown once, and what is saved of it. */
    newCode(
      login: string,
      { resets, madeBy, byTrainer = false }: { resets: boolean; madeBy: string; byTrainer?: boolean },
    ): { code: string; saved: SignInCode } {
      const code = newSignInCode();
      const until = new Date(now().getTime() + CODE_LASTS);
      const hash = signInCodeHash(keys.fingerprint, login, code);
      return { code, saved: { hash, until, resets, byTrainer, madeBy } };
    },

    /**
     * The person behind each login, made where there is none. That an email was here already is never told: only
     * `centres` calls this, and it gives the same answer either way (INV-09). An ID is always a new person.
     */
    async accountsFor(
      people: readonly { readonly login: string; readonly name: string }[],
      session: ClientSession,
    ): Promise<ReadonlyMap<string, string>> {
      const known = await repo.idsOf(people.map(({ login }) => login).filter(isEmail), { session });
      const missing = people.filter(({ login }) => !known.has(login));
      const made = missing.map(({ login, name }) => ({ _id: newId(), login, name }));
      await repo.addUsers(made, { session });
      return new Map([...known, ...made.map(({ _id, login }) => [login, _id] as const)]);
    },

    /**
     * A centre has corrected what it calls somebody. It is their own name too, unless they belong to another centre as
     * well (API 4). Whoever has not accepted its invitation belongs to it only if that invitation made their login:
     * otherwise anybody could rename a stranger by inviting them. Say nothing about which of these it was: it would
     * tell something about elsewhere (INV-09).
     */
    async rename(
      { userId, centreId, status }: Pick<MembershipDoc, 'userId' | 'centreId' | 'status'>,
      name: string,
      session: ClientSession,
    ): Promise<void> {
      if (await memberships.belongsElsewhere(userId, centreId, session)) return;
      await repo.rename(userId, name, { session, onlyIfNew: status !== 'active' });
    },

    /** If so, it may open no staff role: that trainer would have it too. */
    mayTrainerKnowSecret: (userId: string, session: ClientSession): Promise<boolean> =>
      repo.mayTrainerKnowSecret(userId, { session }),

    /**
     * Ends the secret and signs out every device. Refused when the person also works in another centre, or runs the
     * platform: whoever holds the next code would be let in there too (INV-09).
     */
    async endSecret(userId: string, centreId: string | undefined, session: ClientSession): Promise<void> {
      const elsewhere = (await memberships.of(userId, session)).some((own) => own.centreId !== centreId);
      if (centreId === undefined || elsewhere || !(await repo.endSecret(userId, centreId, { session })))
        throw new ApiError('INVALID_STATE', { details: { status: 'active' } });
      await repo.endAll(userId, { session });
    },

    async signIn(input: z.infer<typeof SignInInput>, browser: Browser, audit: AuditOfCall): Promise<Me> {
      const { secret, sharedPhone } = input;
      const login = oneLogin(input.login);
      const device = deviceHash(browser.recognise());
      const isKnown = await repo.isKnown(login, device);
      return locks.guard({ login, device, isKnown }, async () => {
        const user = await repo.userByLogin(login);
        const isRight = await isSecret(user?.secretEndedAt ? undefined : user?.secretHash, secret);
        if (!user || !isRight) throw new ApiError('BAD_CREDENTIALS');
        return letIn({ browser, sharedPhone }, audit, async (_, session) => {
          if (!(await repo.remember(user, device, { session }))) throw new ApiError('BAD_CREDENTIALS');
          return { user };
        });
      });
    },

    async activate(input: z.infer<typeof Activate>, browser: Browser, audit: AuditOfCall) {
      const { code, newSecret, sharedPhone } = input;
      const login = oneLogin(input.login);
      newSecretProblem('newSecret', login, newSecret);
      // Before the code is looked at, so that a wrong ID and a wrong code take the same time.
      const newHash = await hashSecret(newSecret);
      const codeHash = signInCodeHash(keys.fingerprint, login, code);
      const user = await repo.userByLogin(login);
      // Asked for a login that does not exist too, so that the time tells nothing (API 4.1).
      const found = await memberships.codeOf(user?._id ?? newId(), codeHash);
      if (!user || !found) {
        // It may be a code of "pnpm operator". A login without one takes as long. Wrong ones are held back by the limit
        // of ten a minute for one login: in the day it lasts, that is one chance in 75,000.
        const recovery = user?.recovery && user.recovery.until > now() ? user.recovery.hash : undefined;
        if (!(await isSecret(recovery, code)) || !user || recovery === undefined) throw new ApiError('CODE_INVALID');
        return letIn({ browser, sharedPhone }, audit, async (device, session) => {
          const ready = await repo.recover(user._id, recovery, newHash, device, { session });
          if (!ready) throw new ApiError('CODE_INVALID');
          await repo.endAll(user._id, { session });
          await locks.open(login, session);
          return { user: ready };
        });
      }
      const use = async (session: ClientSession) => {
        const opened = await memberships.useCode(user._id, codeHash, session);
        if (opened === undefined) throw new ApiError('CODE_INVALID');
        return opened;
      };

      // Whoever has a secret must know it. The code alone came from a centre, and proves nothing about the person.
      // Only the centre that ended the secret may let them set a new one, by a reset or by inviting them again.
      const endedHere = user.secretEndedAt !== undefined && user.secretEndedBy === found.centreId;
      if (user.secretHash !== undefined && !endedHere) {
        const device = deviceHash(browser.recognise());
        await locks
          .guard({ login, device, isKnown: await repo.isKnown(login, device) }, async () => {
            const isRight = await isSecret(user.secretEndedAt ? undefined : user.secretHash, newSecret);
            if (!isRight) throw new ApiError('BAD_CREDENTIALS');
          })
          .catch((error: unknown) => {
            if (error instanceof ApiError && error.code === 'BAD_CREDENTIALS') throw new ApiError('CODE_INVALID');
            return inCommonWords(error);
          });
        // A trainer who may know this secret would be staff with it. They come in as a trainee, and are made
        // staff after that. A new code for an invitation does not help: it is only a new invitation.
        if (user.trainerMayKnowSecret && found.roles.some((role) => role !== 'trainee'))
          throw new ApiError('CODE_INVALID');
        return letIn({ browser, sharedPhone }, audit, async (_, session) => {
          const startIn = await use(session);
          if (!(await repo.remember(user, device, { session }))) throw new ApiError('CODE_INVALID');
          return { user, startIn };
        });
      }

      return letIn({ browser, sharedPhone }, audit, async (device, session) => {
        const startIn = await use(session);
        const after = endedHere ? { endedBy: found.centreId } : 'first';
        const ready = await repo.setSecret(
          user._id,
          after,
          { secretHash: newHash, trainerMayKnowSecret: found.byTrainer ?? false },
          device,
          { session },
        );
        // Asked again: between the reset and now, they may have joined another centre.
        const elsewhere = (await memberships.of(user._id, session)).some(({ _id }) => _id !== startIn);
        if (!ready || elsewhere) throw new ApiError('CODE_INVALID');
        await repo.endAll(user._id, { session });
        await locks.open(login, session);
        return { user: ready, startIn };
      });
    },

    /**
     * Somebody who only looks around, with one press. A browser that has a guest already keeps it. Whoever is signed in
     * stays so: a look at the first page must never sign them out.
     */
    async enterAsGuest(browser: Browser): Promise<Me> {
      const { token: before } = browser;
      const signedIn = before === undefined ? undefined : await repo.sessionByToken(tokenHash(before));
      if (signedIn && !signedIn.guest) throw new ApiError('FORBIDDEN');
      if (before !== undefined && signedIn)
        return meNow({ userId: signedIn.userId, roles: [] }, { id: signedIn._id, antiForgery: antiForgeryOf(before) });
      if (!demo) throw new ApiError('DEMO_LIMIT');
      await countDemo('guests', MOST_GUESTS);
      const [token, role, time] = [newToken(), 'trainee' as const, now()];
      const { userId, membershipId } = demo.personOf(role);
      const guest: SessionDoc = {
        ...{ _id: newId(), tokenHash: tokenHash(token), userId, membershipId, guest: { role } },
        // Nothing is remembered of the browser itself.
        ...{ device: browser.name, deviceHash: deviceHash(newToken()), sharedPhone: false },
        ...{ createdAt: time, lastSeenAt: time, expiresAt: new Date(time.getTime() + GUEST) },
      };
      await together(client, async (session) => {
        await repo.addSession(guest, { session });
        await demo.endAt(guest._id, guest.expiresAt, session);
      });
      const me = await meNow({ userId, roles: [] }, { id: guest._id, antiForgery: antiForgeryOf(token) });
      browser.keepSession(token, guest.expiresAt);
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
      if (language !== undefined && !READY_LANGUAGES.some((ready) => ready === language))
        throw new ApiError('LANGUAGE_NOT_READY');
      await repo.saveSettings(session, changes);
      return meNow(session, signIn);
    },

    async switchTo(session: Session, signIn: SignIn, to: z.infer<typeof SwitchMembership>): Promise<Me> {
      if ('role' in to) return become(session, signIn, to.role);
      const own = await memberships.of(session.userId);
      if (!own.some(({ _id }) => _id === to.membershipId)) throw new ApiError('NOT_FOUND');
      await repo.activate(signIn.id, to.membershipId);
      if (session.guestVisit === undefined) await memberships.seen(to.membershipId);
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
      const { secretHash } = user;
      const device = deviceHash(browser.recognise());
      await prove(user, signIn, current).catch(inCommonWords);
      if (secretHash === undefined) throw new ApiError('BAD_CREDENTIALS');
      const nextHash = await hashSecret(next);
      await together(client, async (session) => {
        if (!(await repo.changeSecret(userId, secretHash, nextHash, device, { session })))
          throw new ApiError('BAD_CREDENTIALS');
        await repo.endAll(userId, { session, but: signIn.id });
        await audit.record({ target: { kind: 'user', id: userId } }, { session });
      });
    },

    async sessions({ userId, guestVisit }: Session, signIn: SignIn) {
      // Other guests are the same person, and each sees only their own sign-in (INV-22).
      const all = (await repo.sessionsOf(userId)).filter(({ _id }) => guestVisit === undefined || _id === guestVisit);
      const items = all.map(({ _id, device, lastSeenAt }) => ({
        id: _id,
        device,
        lastSeen: lastSeenAt.toISOString(),
        current: _id === signIn.id,
      }));
      return { items };
    },

    async endSession(
      { userId, guestVisit }: Session,
      signIn: SignIn,
      id: string,
      browser: Browser,
      audit: AuditOfCall,
    ): Promise<undefined> {
      await together(client, async (session) => {
        const isOwn = guestVisit === undefined || id === guestVisit;
        if (!isOwn || !(await repo.end(userId, id, { session }))) throw new ApiError('NOT_FOUND');
        await audit.record({ target: { kind: 'session', id } }, { session });
      });
      if (id === signIn.id) browser.dropSession();
    },
  };
}
