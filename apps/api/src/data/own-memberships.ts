import { dayInIndia } from '@caresim/contracts';
import type { ClientSession, Db } from 'mongodb';
import { now } from '../clock.ts';
import type { BatchDoc, MembershipDoc, ScopedDocs, SignInCode } from './collections.ts';

export type OwnMembership = Pick<MembershipDoc, '_id' | 'centreId' | 'roles'>;
export type OwnMemberships = ReturnType<typeof ownMemberships>;

/**
 * The one question about centres that no scope can limit, because its answer is what scopes are made from:
 * where does this person work? It takes a person and nothing else, and gives only their own (INV-09).
 */
export function ownMemberships(db: Db) {
  const memberships = db.collection<MembershipDoc>('memberships');
  const centres = db.collection<ScopedDocs['centres']>('centres');
  const batches = db.collection<BatchDoc>('batches');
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

    /** Whether another centre has them too, or has invited them. Which one, nobody learns. */
    async belongsElsewhere(userId: string, centreId: string, session: ClientSession): Promise<boolean> {
      const elsewhere = { userId, centreId: { $ne: centreId }, status: { $ne: 'removed' } } as const;
      return (await memberships.findOne(elsewhere, { projection: { _id: 1 }, session })) !== null;
    },

    /**
     * The centre where they work, if it is the only one, they manage it, and nobody else does. Of the others there it
     * tells nothing else. Somebody who was only invited does not manage it yet.
     */
    async managesAlone(userId: string, session?: ClientSession): Promise<string | undefined> {
      const options = session ? { session } : {};
      const [own, second] = await memberships.find({ userId, status: 'active' }, options).limit(2).toArray();
      if (!own || second || !own.roles.includes('manager')) return undefined;
      const another = { centreId: own.centreId, userId: { $ne: userId }, status: 'active', roles: 'manager' } as const;
      return (await memberships.findOne(another, { ...options, projection: { _id: 1 } })) ? undefined : own.centreId;
    },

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

    /**
     * Invitations that nobody has accepted yet, with their places in a batch, given to the person they were meant for
     * (identity/recovery.ts). Their codes end: nobody can say who holds them. The centre makes new ones.
     */
    async giveInvitations(from: string, to: string, session: ClientSession): Promise<void> {
      const open = await memberships.find({ userId: from, status: 'invited' }, { session }).toArray();
      for (const { _id, centreId, invitedTo } of open) {
        await memberships.updateOne({ _id }, { $set: { userId: to, code: null } }, { session });
        // The batch of the invitation, or where the centre has moved them since. Other archived ones are history.
        const theirs = {
          $or: [{ status: 'active' as const }, ...(invitedTo === undefined ? [] : [{ _id: invitedTo }])],
        };
        for (const place of ['trainerIds', 'memberIds'] as const)
          await batches.updateMany(
            { centreId, [place]: from, ...theirs },
            // Another "rev", so that a page that is open now cannot write the old person back.
            { $set: { [`${place}.$`]: to }, $inc: { rev: 1 } },
            { session },
          );
      }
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
