import type { ClientSession, Db } from 'mongodb';
import { now } from '../../clock.ts';
import type { GuestRole, SessionDoc, UserDoc } from '../../data/collections.ts';
import { system } from '../../data/repository.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';

/** How many of a person's browsers are remembered. */
const DEVICES = 20;
type In = { readonly session: ClientSession };

/** Users and their sessions. No other module may use these collections. */
export function identityRepo(db: Db) {
  const users = system(db, 'users');
  const sessions = system(db, 'sessions');
  // MongoDB removes old ones about once a minute, so each question also asks for the time.
  const running = () => ({ expiresAt: { $gt: now() } });

  return {
    userByLogin: (login: string) => users.findOne({ login }),
    user: (id: string) => users.findOne({ _id: id }),
    sessionByToken: (tokenHash: string) => sessions.findOne({ tokenHash, ...running() }),
    session: (userId: string, id: string) => sessions.findOne({ _id: id, userId, ...running() }),
    /** The one used last comes first. */
    sessionsOf: (userId: string) =>
      sessions
        .find({ userId, ...running() })
        .sort({ lastSeenAt: -1 })
        .toArray(),

    async isKnown(login: string, device: string): Promise<boolean> {
      return Boolean(await users.findOne({ login, devices: device }, { projection: { _id: 1 } }));
    },

    /** False if the PIN was changed or reset while this one was being checked. */
    async remember({ _id, secretHash }: UserDoc, device: string, { session }: In): Promise<boolean> {
      const same = { _id, secretEndedAt: { $exists: false }, ...(secretHash === undefined ? {} : { secretHash }) };
      await users.updateOne(same, { $pull: { devices: device } }, { session });
      const newest = { $each: [device], $slice: -DEVICES };
      return (await users.updateOne(same, { $push: { devices: newest } }, { session })).matchedCount === 1;
    },

    /**
     * A secret without knowing the old one. Only for someone who never had one, or whose secret was ended by this same
     * centre. Nothing if neither is so, never for the operator, and not while a code of "pnpm operator" waits: the
     * person it was given to comes first (INV-09).
     */
    setSecret(
      id: string,
      after: 'first' | { endedBy: string },
      { secretHash, trainerMayKnowSecret }: { secretHash: string; trainerMayKnowSecret: boolean },
      device: string,
      { session }: In,
    ) {
      const ready =
        after === 'first'
          ? { secretHash: { $exists: false }, 'recovery.until': { $not: { $gt: now() } } }
          : { secretEndedAt: { $exists: true }, secretEndedBy: after.endedBy };
      return users.findOneAndUpdate(
        { _id: id, operator: { $ne: true }, madeUp: { $ne: true }, ...ready },
        {
          $set: { secretHash, trainerMayKnowSecret, adultConfirmedAt: now(), devices: [device] },
          $unset: { secretEndedAt: 1, secretEndedBy: 1, recovery: 1 },
        },
        { session, returnDocument: 'after' },
      );
    },

    /** Uses that code up, for the operator too. Of two calls at once, one gets nothing. */
    recover(id: string, recoveryHash: string, secretHash: string, device: string, { session }: In) {
      return users.findOneAndUpdate(
        { _id: id, 'recovery.hash': recoveryHash, 'recovery.until': { $gt: now() }, madeUp: { $ne: true } },
        {
          $set: { secretHash, trainerMayKnowSecret: false, adultConfirmedAt: now(), devices: [device] },
          $unset: { secretEndedAt: 1, secretEndedBy: 1, recovery: 1 },
        },
        { session, returnDocument: 'after' },
      );
    },

    /** From now on the secret does not work. False for the operator, whom no centre may reset. */
    async endSecret(id: string, centreId: string, { session }: In): Promise<boolean> {
      const change = { $set: { secretEndedAt: now(), secretEndedBy: centreId } };
      return (await users.updateOne({ _id: id, operator: { $ne: true } }, change, { session })).matchedCount === 1;
    },

    /** Changes of what one person agrees to happen one after another. Call it first in the transaction. */
    async consentTurn({ userId, guestVisit }: Session, { session }: In): Promise<void> {
      const consentChange = newId();
      // The person whom a guest is for now belongs to all guests, so the guest's own sign-in is written on instead.
      if (guestVisit === undefined) await users.updateOne({ _id: userId }, { $set: { consentChange } }, { session });
      else
        await sessions.updateOne({ _id: guestVisit }, { $set: { 'guest.consentChange': consentChange } }, { session });
    },

    async mayTrainerKnowSecret(id: string, { session }: In): Promise<boolean> {
      return Boolean(await users.findOne({ _id: id, trainerMayKnowSecret: true }, { session, projection: { _id: 1 } }));
    },

    async idsOf(logins: readonly string[], { session }: In): Promise<Map<string, string>> {
      const found = await users.find({ login: { $in: [...logins] } }, { session, projection: { login: 1 } }).toArray();
      return new Map(found.map(({ _id, login }) => [login, _id]));
    },
    async addUsers(docs: readonly UserDoc[], { session }: In): Promise<void> {
      if (docs.length > 0) await users.insertMany([...docs], { session });
    },

    async rename(id: string, name: string, { session, onlyIfNew }: In & { onlyIfNew: boolean }): Promise<void> {
      const isNew = { secretHash: { $exists: false }, recovery: { $exists: false }, operator: { $ne: true } };
      await users.updateOne({ _id: id, ...(onlyIfNew ? isNew : {}) }, { $set: { name } }, { session });
    },

    /** False if someone else changed it a moment ago. */
    async changeSecret(id: string, from: string, to: string, device: string, { session }: In): Promise<boolean> {
      const change = { $set: { secretHash: to, devices: [device] } };
      return (await users.updateOne({ _id: id, secretHash: from }, change, { session })).matchedCount === 1;
    },

    async saveSettings({ userId, guestVisit }: Session, changes: Readonly<Record<string, unknown>>): Promise<void> {
      const at = guestVisit === undefined ? 'settings' : 'guest.settings';
      const set = Object.fromEntries(
        Object.entries(changes).flatMap(([name, value]) => (value === undefined ? [] : [[`${at}.${name}`, value]])),
      );
      if (Object.keys(set).length === 0) return;
      if (guestVisit === undefined) await users.updateOne({ _id: userId }, { $set: set });
      else await sessions.updateOne({ _id: guestVisit }, { $set: set });
    },

    async addSession(doc: SessionDoc, { session }: In): Promise<void> {
      await sessions.insertOne(doc, { session });
    },
    async seen(id: string): Promise<void> {
      await sessions.updateOne({ _id: id }, { $set: { lastSeenAt: now() } });
    },
    async activate(id: string, membershipId: string): Promise<void> {
      await sessions.updateOne({ _id: id }, { $set: { membershipId } });
    },
    guest: async (guestVisit: string) => (await sessions.findOne({ _id: guestVisit, ...running() }))?.guest,
    /** From now on this guest is somebody else. */
    async become(id: string, role: GuestRole, as: { userId: string; membershipId: string }): Promise<void> {
      await sessions.updateOne({ _id: id }, { $set: { ...as, 'guest.role': role } });
    },
    /** One more visit, if they may begin another. In one step, so that many at once are not too many. */
    async takeVisit(id: string, most: number): Promise<boolean> {
      const mayStill = { _id: id, guest: { $exists: true }, 'guest.visits': { $not: { $gte: most } }, ...running() };
      return (await sessions.updateOne(mayStill, { $inc: { 'guest.visits': 1 } })).matchedCount === 1;
    },
    /** Whether there is still something to make for this guest. Of two calls at once, one makes it. */
    async takeOwnThings(id: string, { session }: In): Promise<boolean> {
      const without = { _id: id, 'guest.hasOwnThings': { $ne: true } };
      const change = { $set: { 'guest.hasOwnThings': true } } as const;
      return (await sessions.updateOne(without, change, { session })).matchedCount === 1;
    },
    /** Whoever was signed in in this browser. */
    async endIn(deviceHash: string, { session }: In): Promise<void> {
      await sessions.deleteMany({ deviceHash }, { session });
    },
    async end(userId: string, id: string, options: Partial<In> = {}): Promise<boolean> {
      return (await sessions.deleteOne({ _id: id, userId, ...running() }, options)).deletedCount === 1;
    },
    async endAll(userId: string, { session, but }: In & { but?: string }): Promise<void> {
      await sessions.deleteMany({ userId, ...(but === undefined ? {} : { _id: { $ne: but } }) }, { session });
    },
  };
}
