import { type AuditEntry, type ListAudit, type RouteId, startOfDayInIndia } from '@caresim/contracts';
import type { Db, Filter } from 'mongodb';
import type { z } from 'zod';
import type { AuditDoc, MembershipDoc } from '../../data/collections.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { Session } from '../../http/session.ts';

const DAY = 86_400_000; // India has no summer time, so every day is this long.

/**
 * In the log, but not on the page. Signing in changes nothing (API 1.8). What a person agrees to is their own matter,
 * and they see it under Privacy (API 1.6).
 */
export const NOT_SHOWN: readonly RouteId[] = ['auth.signIn', 'me.giveConsent', 'me.withdrawConsent'];

/** What people changed in one centre, for its managers. */
export function createActivity(db: Db) {
  const scopes = createScopes(db);
  const [audit, memberships] = [scoped(db, 'audit'), scoped(db, 'memberships')];

  /**
   * The log holds logins' IDs, which are the same in every centre. Shown is the ID that this centre has for the
   * person, and the name it gave them, so two centres cannot find out that they share somebody (INV-09).
   */
  function shown(doc: AuditDoc, people: ReadonlyMap<string, MembershipDoc>): AuditEntry {
    const { _id, createdAt, actorId, byCopilot, action, target, before, after } = doc;
    const actor = people.get(actorId);
    const about = target.kind === 'user' ? people.get(target.id) : undefined;
    // Somebody this centre has no entry for, such as a guest. The line stays, and says nothing about who.
    const nobody = { id: _id, name: '' };
    return {
      ...{ id: _id, at: createdAt.toISOString(), byCopilot, action },
      actor: actor ? { id: actor._id, name: actor.name } : nobody,
      target: target.kind === 'user' ? { kind: 'person', id: about?._id ?? _id } : target,
      ...(before ? { before: before as NonNullable<AuditEntry['before']> } : {}),
      ...(after ? { after: after as NonNullable<AuditEntry['after']> } : {}),
    };
  }

  return {
    async list(caller: Session, { actorId, action, from, to, limit, cursor }: z.infer<typeof ListAudit>) {
      const scope = scopes.centre(caller);
      // Someone of another centre gives an empty page, exactly like someone who does not exist.
      const actor = actorId && (await memberships.find(scope, { _id: actorId }));
      const asks: Filter<AuditDoc>[] = [
        { action: { $nin: [...NOT_SHOWN] } },
        actorId === undefined ? {} : { actorId: actor ? actor.userId : { $in: [] } },
        action === undefined ? {} : { action },
        from === undefined ? {} : { createdAt: { $gte: startOfDayInIndia(from) } },
        to === undefined ? {} : { createdAt: { $lt: new Date(startOfDayInIndia(to).getTime() + DAY) } },
      ];
      const page = { limit, ...(cursor === undefined ? {} : { cursor }) };
      const { items, next } = await audit.page(scope, { $and: asks }, page);
      const logins = items.flatMap(({ actorId, target }) => [actorId, ...(target.kind === 'user' ? [target.id] : [])]);
      const people = await memberships.list(scope, { userId: { $in: [...new Set(logins)] } });
      const byLogin = new Map(people.map((person) => [person.userId, person]));
      return { items: items.map((doc) => shown(doc, byLogin)), ...(next === undefined ? {} : { next }) };
    },
  };
}
