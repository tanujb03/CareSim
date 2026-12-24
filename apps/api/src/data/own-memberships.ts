import type { ClientSession, Db } from 'mongodb';
import type { MembershipDoc, ScopedDocs } from './collections.ts';

export type OwnMembership = Pick<MembershipDoc, '_id' | 'centreId' | 'roles'>;
export type OwnMemberships = ReturnType<typeof ownMemberships>;

/**
 * The one question about centres that no scope can limit, because its answer is what scopes are made from:
 * where does this person work? It takes a person and nothing else, and gives only their own (INV-09).
 */
export function ownMemberships(db: Db) {
  const memberships = db.collection<MembershipDoc>('memberships');
  const centres = db.collection<ScopedDocs['centres']>('centres');
  return {
    /** Only where they work now. The oldest first, so the order never changes. */
    of: (userId: string, session?: ClientSession): Promise<OwnMembership[]> =>
      memberships
        .find({ userId, status: 'active' }, { projection: { centreId: 1, roles: 1 }, ...(session ? { session } : {}) })
        .sort({ _id: 1 })
        .toArray(),

    /** They accepted: every invitation to this person is now a membership. */
    async accept(userId: string, session: ClientSession): Promise<void> {
      await memberships.updateMany({ userId, status: 'invited' }, { $set: { status: 'active' } }, { session });
    },

    async namesOfCentres(own: readonly OwnMembership[]): Promise<ReadonlyMap<string, string>> {
      const ids = own.map(({ centreId }) => centreId);
      const found = await centres.find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray();
      return new Map(found.map(({ _id, name }) => [_id, name]));
    },
  };
}
