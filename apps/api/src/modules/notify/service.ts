import type { ListNotifications, Notification, ReadNotifications } from '@caresim/contracts';
import { messageText } from '@caresim/lang';
import type { Db, MongoClient } from 'mongodb';
import type { z } from 'zod';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { ApiError } from '../../http/errors.ts';
import type { Session } from '../../http/session.ts';
import type { Identity } from '../identity/service.ts';

type Parts = { readonly client: MongoClient; readonly db: Db; readonly identity: Pick<Identity, 'languageOf'> };
export type Notify = ReturnType<typeof createNotify>;

/** A person's own messages. Writing one is data/messages.ts. */
export function createNotify({ client, db, identity }: Parts) {
  const scopes = createScopes(db);
  const notifications = scoped(db, 'notifications');

  return {
    async list(caller: Session, { unread, limit, cursor }: z.infer<typeof ListNotifications>) {
      const ask = unread === undefined ? {} : { read: !unread };
      const page = { limit, ...(cursor === undefined ? {} : { cursor }) };
      const [language, { items, next }] = await Promise.all([
        identity.languageOf(caller),
        notifications.page(scopes.self(caller), ask, page),
      ]);
      const shown = items.map(async ({ _id, kind, values, about, link, read, createdAt }): Promise<Notification> => {
        const text = await messageText(kind, values, language);
        const named = about ? { about: about[language] ?? about.en } : {};
        return { id: _id, kind, text, ...named, link, at: createdAt.toISOString(), read };
      });
      return { items: await Promise.all(shown), ...(next === undefined ? {} : { next }) };
    },

    /** All of the named ones, or none: an ID that is not theirs does not exist. */
    async read(caller: Session, which: z.infer<typeof ReadNotifications>) {
      const scope = scopes.self(caller);
      await together(client, async (session) => {
        const ids = 'ids' in which ? [...new Set(which.ids)] : undefined;
        if (ids) {
          const found = await notifications.list(scope, { _id: { $in: ids } }, { session });
          if (found.length < ids.length) throw new ApiError('NOT_FOUND');
        }
        const ask = { read: false, ...(ids ? { _id: { $in: ids } } : {}) };
        await notifications.noteAll(scope, ask, { read: true }, { session });
      });
      return { unread: await notifications.count(scope, { read: false }) };
    },
  };
}
