import type { Document } from 'mongodb';
import type { ScopedDocs, ScopedName, VersionDoc } from './collections.ts';

type Status = VersionDoc['status'];
const NEVER: readonly Status[] = [];
const DRAFT: readonly Status[] = ['draft'];
const NOT_YET_OPEN: readonly Status[] = ['draft', 'in_review', 'approved'];

type Locks<D> = {
  /** The states in which a field may be changed. A field that is not named may always be. */
  readonly fields: { readonly [F in keyof D]?: readonly string[] };
  /** What may never be again once the document has left these states. */
  readonly onlyBefore: readonly string[];
  /** The states in which it may be taken away. */
  readonly removed: readonly string[];
};

/**
 * What the database itself refuses, whoever asks and by whatever way. The contents of a scenario are judged and
 * practised as they were sent to review, so they stay as they are from then on. Which languages are on, and the
 * fingerprint, are settled by publishing. After that a version can only be paused, started again or retired (INV-04).
 */
const LOCKS: { readonly [N in ScopedName]?: Locks<ScopedDocs[N]> } = {
  scenarioVersions: {
    fields: {
      ...{ scenarioId: NEVER, n: NEVER, authorId: NEVER, content: DRAFT, writerIds: DRAFT },
      ...{ languages: NOT_YET_OPEN, fingerprint: NOT_YET_OPEN, decisions: NOT_YET_OPEN, goalWording: NOT_YET_OPEN },
    },
    onlyBefore: NOT_YET_OPEN,
    removed: DRAFT,
  },
};

/** What a change also asks of the document it changes. The question goes with the write, so nothing comes between. */
export function unlockedFor(name: ScopedName, changes: object, without: readonly string[] = []): Document {
  const locks: Locks<Record<string, unknown>> | undefined = LOCKS[name];
  if (!locks) return {};
  // "content.text" is a part of "content".
  const fields = [...Object.keys(changes), ...without].map((field) => field.split('.')[0] ?? '');
  const states = fields.flatMap((field) => {
    const allowed = locks.fields[field];
    return allowed ? [allowed] : [];
  });
  if ('status' in changes && locks.onlyBefore.includes(String(changes.status))) states.push(locks.onlyBefore);
  return states.length === 0 ? {} : { $and: states.map((allowed) => ({ status: { $in: [...allowed] } })) };
}

export const removableFrom = (name: ScopedName): Document => {
  const locks = LOCKS[name];
  return locks ? { status: { $in: [...locks.removed] } } : {};
};
