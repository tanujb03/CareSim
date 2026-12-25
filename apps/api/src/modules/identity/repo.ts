import type { ClientSession, Db } from 'mongodb';
import { now } from '../../clock.ts';
import type { SessionDoc, UserDoc } from '../../data/collections.ts';
import { system } from '../../data/repository.ts';
import { newId } from '../../ids.ts';

/** How many of a person's browsers are remembered. */
const DEVICES = 20;
/** The code has a thousand million values. After this many wrong ones it is worth nothing, whoever tries. */
const RECOVERY_TRIES = 20;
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
     * centre. Nothing if neither is so, and never for the operator.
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
          ? { secretHash: { $exists: false } }
          : { secretEndedAt: { $exists: true }, secretEndedBy: after.endedBy };
      return users.findOneAndUpdate(
        { _id: id, operator: { $ne: true }, ...ready },
        {
          $set: { secretHash, trainerMayKnowSecret, adultConfirmedAt: now(), devices: [device] },
          $unset: { secretEndedAt: 1, secretEndedBy: 1, recovery: 1 },
        },
        { session, returnDocument: 'after' },
      );
    },

    /** The hash of the code of "pnpm operator", if it may still be tried. Each question counts as one try. */
    async tryRecovery(login: string): Promise<string | undefined> {
      const open = { login, 'recovery.until': { $gt: now() }, 'recovery.tries': { $lt: RECOVERY_TRIES } };
      return (await users.findOneAndUpdate(open, { $inc: { 'recovery.tries': 1 } }))?.recovery?.hash;
    },
    /** Uses that code up, for the operator too. Of two calls at once, one gets nothing. */
    recover(id: string, recoveryHash: string, secretHash: string, device: string, { session }: In) {
      return users.findOneAndUpdate(
        { _id: id, 'recovery.hash': recoveryHash },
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
    async consentTurn(id: string, { session }: In): Promise<void> {
      await users.updateOne({ _id: id }, { $set: { consentChange: newId() } }, { session });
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

    /** False if someone else changed it a moment ago. */
    async changeSecret(id: string, from: string, to: string, device: string, { session }: In): Promise<boolean> {
      const change = { $set: { secretHash: to, devices: [device] } };
      return (await users.updateOne({ _id: id, secretHash: from }, change, { session })).matchedCount === 1;
    },

    async saveSettings(id: string, changes: Readonly<Record<string, unknown>>): Promise<void> {
      const set = Object.fromEntries(
        Object.entries(changes).flatMap(([name, value]) => (value === undefined ? [] : [[`settings.${name}`, value]])),
      );
      if (Object.keys(set).length > 0) await users.updateOne({ _id: id }, { $set: set });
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
