import type { ClientSession, Db } from 'mongodb';
import { now } from '../../clock.ts';
import type { SessionDoc, UserDoc } from '../../data/collections.ts';
import { system } from '../../data/repository.ts';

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

    /** False if the PIN was changed while this one was being checked. */
    async remember({ _id, secretHash }: UserDoc, device: string, { session }: In): Promise<boolean> {
      const same = { _id, ...(secretHash === undefined ? {} : { secretHash }) };
      await users.updateOne(same, { $pull: { devices: device } }, { session });
      const newest = { $each: [device], $slice: -DEVICES };
      return (await users.updateOne(same, { $push: { devices: newest } }, { session })).matchedCount === 1;
    },

    /** Uses the code up: of two at once, one gets the person and the other nothing. */
    useCode: (login: string, codeHash: string, secretHash: string, device: string, { session }: In) =>
      users.findOneAndUpdate(
        { login, 'code.hash': codeHash, 'code.until': { $gt: now() } },
        { $set: { secretHash, adultConfirmedAt: now(), devices: [device] }, $unset: { code: 1 } },
        { session, returnDocument: 'after' },
      ),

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
