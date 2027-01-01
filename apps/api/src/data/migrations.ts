import type { CreateIndexesOptions, Db, IndexSpecification } from 'mongodb';
import { RULES, type ScopedName, type SystemDocs } from './collections.ts';

type Name = ScopedName | keyof SystemDocs;
type Index = readonly [IndexSpecification, CreateIndexesOptions?];

const unique = { unique: true };
/** MongoDB removes the document once this time has passed. It looks about once a minute. */
const expires = { expireAfterSeconds: 0 };

/** SDD 16.2. A test compares this with the table. */
const INDEXES: Readonly<Record<Name, readonly Index[]>> = {
  users: [[{ login: 1 }, unique]],
  sessions: [
    [{ tokenHash: 1 }, unique],
    [{ expiresAt: 1 }, expires],
  ],
  centres: [],
  memberships: [[{ userId: 1, centreId: 1 }, unique]],
  batches: [[{ centreId: 1, status: 1 }]],
  frameworks: [[{ code: 1, version: 1 }, unique]],
  goals: [[{ centreId: 1 }]],
  scenarios: [[{ centreId: 1, status: 1 }]],
  scenarioVersions: [[{ scenarioId: 1, n: 1 }, unique]],
  assignments: [[{ centreId: 1, status: 1, due: 1 }], [{ recipients: 1 }]],
  attempts: [
    // Only while the attempt is open: closing it removes the key.
    [{ openKey: 1 }, { ...unique, partialFilterExpression: { openKey: { $type: 'string' } } }],
    [{ centreId: 1, status: 1, updatedAt: 1 }],
  ],
  turns: [
    [{ attemptId: 1, n: 1 }, unique],
    [{ attemptId: 1, turnId: 1 }, unique],
  ],
  debriefs: [[{ attemptId: 1, version: 1 }, unique]],
  reviews: [[{ centreId: 1, createdAt: 1 }], [{ attemptId: 1 }]],
  signals: [[{ attemptId: 1 }]],
  photos: [[{ deleteBy: 1 }, expires]],
  grants: [[{ personId: 1, until: 1 }], [{ centreId: 1, kind: 1 }]],
  consents: [[{ userId: 1, purpose: 1 }]],
  confirmations: [[{ expiresAt: 1 }, expires]],
  notifications: [[{ userId: 1, read: 1, createdAt: 1 }]],
  copilotRuns: [[{ userId: 1, createdAt: 1 }], [{ deleteBy: 1 }, expires]],
  jobs: [[{ status: 1, runAt: 1 }]],
  usage: [[{ provider: 1, day: 1 }, unique]],
  limits: [[{ until: 1 }, expires]],
  audit: [[{ centreId: 1, createdAt: 1 }]],
};

/**
 * Every change to the database, in order. All of them run at each start, before the API listens (SDD 22),
 * so each must be safe to run again, and by two servers at once. A released script is never edited: add one.
 */
export const MIGRATIONS: readonly { readonly name: string; run(db: Db): Promise<void> }[] = [
  {
    name: '0001-collections-and-indexes',
    async run(db) {
      const there = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
      await Promise.all(
        Object.entries(INDEXES).map(async ([name, indexes]) => {
          // Made by hand, because `centres` has no index that would make it.
          if (!there.has(name)) await db.createCollection(name).catch(unlessItExists);
          for (const [fields, options] of indexes) await db.collection(name).createIndex(fields, options);
        }),
      );
    },
  },
];

function unlessItExists(error: { code?: number }): void {
  if (error.code !== 48) throw error; // 48: another server made it a moment ago.
}

export async function migrate(db: Db): Promise<void> {
  for (const { run } of MIGRATIONS) await run(db);
}

export const COLLECTION_NAMES = Object.keys(INDEXES) as Name[];
export const SCOPED_NAMES = Object.keys(RULES) as ScopedName[];
