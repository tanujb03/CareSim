import type { ClientSession, Db } from 'mongodb';
import { now } from '../clock.ts';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import type { NotificationDoc } from './collections.ts';

type Message = Pick<NotificationDoc, 'kind' | 'values' | 'about' | 'link'>;

/**
 * Writes messages for other people, in the same transaction as what they are about. Like the audit log, it cannot go
 * through repository.ts: there, nobody reaches what belongs to somebody else. Reading does go through it, and gives
 * each person their own only. `to` are logins' IDs that the caller found within their own scope.
 */
export function createMessages(db: Db) {
  const messages = db.collection<NotificationDoc>('notifications');
  return {
    async send(
      by: Pick<Session, 'guestVisit'>,
      to: readonly string[],
      message: Message,
      options: { readonly session?: ClientSession } = {},
    ): Promise<void> {
      if (to.length === 0) return;
      const same = { ...message, ...(by.guestVisit === undefined ? {} : { guestVisit: by.guestVisit }) };
      const docs = [...new Set(to)].map((userId) => ({
        ...{ _id: newId(), userId, ...same, read: false, createdAt: now() },
      }));
      await messages.insertMany(docs, options);
    },
  };
}
