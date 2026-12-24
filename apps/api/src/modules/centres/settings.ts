import type { Centre, UpdateCentre } from '@caresim/contracts';
import type { z } from 'zod';
import type { ScopedDocs } from '../../data/collections.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { AuditOfCall } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import { createTurns } from './changes.ts';
import type { CentresParts } from './people.ts';

const shown = (doc: ScopedDocs['centres']): Centre => {
  const { _id, rev, name, code, languages, keepMonths, trainersPublishDirectly, independentLimit } = doc;
  return { id: _id, rev, name, code, languages, keepMonths, trainersPublishDirectly, independentLimit };
};

/** The centre where the caller is working now. */
export function createSettings({ client, db }: Pick<CentresParts, 'client' | 'db'>) {
  const [centres, scopes] = [scoped(db, 'centres'), createScopes(db)];
  const oneAtATime = createTurns(db);
  const own = async (caller: Session, session = {}) => {
    const scope = scopes.centre(caller);
    return centres.get(scope, scope.centreId ?? '', session);
  };
  return {
    get: async (caller: Session): Promise<Centre> => shown(await own(caller)),

    update: (caller: Session, { rev, ...given }: z.infer<typeof UpdateCentre>, audit: AuditOfCall): Promise<Centre> =>
      together(client, async (session) => {
        await oneAtATime(caller, session); // Also refuses whoever stopped being a manager a moment ago.
        const before = shown(await own(caller, { session }));
        const changes = Object.fromEntries(
          Object.entries(given).flatMap(([name, value]) => {
            if (value === undefined) return [];
            return [[name, Array.isArray(value) ? [...new Set(value)] : value]];
          }),
        );
        const saved = shown(await centres.edit(scopes.centre(caller), before.id, rev, changes, { session }));
        const was = Object.fromEntries(Object.keys(changes).map((name) => [name, before[name as keyof Centre]]));
        await audit.record({ target: { kind: 'centre', id: before.id }, before: was, after: changes }, { session });
        return saved;
      }),
  };
}
