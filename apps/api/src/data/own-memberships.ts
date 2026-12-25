import { dayInIndia } from '@caresim/contracts';
import type { ClientSession, Db } from 'mongodb';
import { now } from '../clock.ts';
import type { MembershipDoc, ScopedDocs, SignInCode } from './collections.ts';

export type OwnMembership = Pick<MembershipDoc, '_id' | 'centreId' | 'roles'>;
export type OwnMemberships = ReturnType<typeof ownMemberships>;

/**
 * The one question about centres that no scope can limit, because its answer is what scopes are made from:
 * where does this person work? It takes a person and nothing else, and gives only their own (INV-09).
 */
export function ownMemberships(db: Db) {
  const memberships = db.collection<MembershipDoc>('memberships');
  const centres = db.collection<ScopedDocs['centres']>('centres');
  // The hash fits one login only, and here it is asked together with that login's person.
  const opens = (userId: string, hash: string) => ({
    ...{ userId, 'code.hash': hash, 'code.until': { $gt: now() } },
    status: { $in: ['invited', 'active'] satisfies MembershipDoc['status'][] },
  });
  return {
    /** Only where they work now. The oldest first, so the order never changes. */
    of: (userId: string, session?: ClientSession): Promise<OwnMembership[]> =>
      memberships
        .find({ userId, status: 'active' }, { projection: { centreId: 1, roles: 1 }, ...(session ? { session } : {}) })
        .sort({ _id: 1 })
        .toArray(),

    /** The code that this person's hash fits, if one of their centres made it. It is not used up. */
    async codeOf(
      userId: string,
      hash: string,
    ): Promise<(SignInCode & Pick<MembershipDoc, 'centreId' | 'roles'>) | undefined> {
      const found = await memberships.findOne(opens(userId, hash), { projection: { code: 1, centreId: 1, roles: 1 } });
      return found?.code ? { ...found.code, centreId: found.centreId, roles: found.roles } : undefined;
    },

    /**
     * Uses the code up, and opens the one membership it was made for. The person's other invitations stay as they
     * are: a code from one centre says nothing about another. Of two calls at once, one gets nothing.
     */
    async useCode(userId: string, hash: string, session: ClientSession): Promise<string | undefined> {
      const opened = { $set: { status: 'active', code: null } } as const;
      return (await memberships.findOneAndUpdate(opens(userId, hash), opened, { session }))?._id;
    },

    /** Invitations that nobody has accepted yet, given to the person they were meant for (identity/recovery.ts). */
    async giveInvitations(from: string, to: string, session: ClientSession): Promise<void> {
      await memberships.updateMany({ userId: from, status: 'invited' }, { $set: { userId: to } }, { session });
    },

    /** Only the day, and only for the centre where they are working. Saved once a day. */
    async seen(id: string, session?: ClientSession): Promise<void> {
      const lastSeenOn = dayInIndia(now());
      const change = { $set: { lastSeenOn } };
      await memberships.updateOne({ _id: id, lastSeenOn: { $ne: lastSeenOn } }, change, session ? { session } : {});
    },

    async namesOfCentres(own: readonly OwnMembership[]): Promise<ReadonlyMap<string, string>> {
      const ids = own.map(({ centreId }) => centreId);
      const found = await centres.find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray();
      return new Map(found.map(({ _id, name }) => [_id, name]));
    },
  };
}
