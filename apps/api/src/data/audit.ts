import type { RouteId } from '@caresim/contracts';
import type { ClientSession, Db } from 'mongodb';
import { now } from '../clock.ts';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import type { AuditDoc } from './collections.ts';

/** The record is wording by language, such as that of a centre's goal. */
type Value = string | number | boolean | null | readonly string[] | Readonly<Record<string, string>>;
export type AuditEntry = {
  readonly target: { readonly kind: string; readonly id: string };
  /** Only the fields that changed. Never conversation text (API 3). */
  readonly before?: Readonly<Record<string, Value>>;
  readonly after?: Readonly<Record<string, Value>>;
};
export type Audit = {
  /** Several entries when one call changed several things, such as inviting a class. */
  record(
    by: Pick<Session, 'userId' | 'centreId' | 'guestVisit'>,
    call: { readonly action: RouteId; readonly byCopilot: boolean },
    entries: readonly AuditEntry[],
    options?: { readonly session?: ClientSession },
  ): Promise<void>;
};

const NEVER = [
  ...['secret', 'pin', 'password', 'code', 'token'],
  ...['text', 'heard', 'reply', 'quote', 'transcript', 'note'],
];

/** The names of all fields, however deep. */
const namesIn = (value: unknown): string[] =>
  typeof value !== 'object' || value === null
    ? []
    : Object.entries(value).flatMap(([name, inner]) => [name, ...namesIn(inner)]);

/**
 * The audit log is only added to. Reading it goes through repository.ts, limited to the centre. Writing does not,
 * because an operator belongs to no centre and is still recorded.
 */
export function createAudit(db: Db): Audit {
  const log = db.collection<Omit<AuditDoc, 'centreId'> & { centreId?: string }>('audit');
  return {
    async record({ userId, centreId, guestVisit }, { action, byCopilot }, entries, options = {}) {
      if (entries.length === 0) throw new Error('Nothing to record');
      const docs = entries.map(({ target, before, after }) => {
        const field = NEVER.find((name) => namesIn([before, after]).includes(name));
        if (field) throw new Error(`"${field}" may not be in the audit log`);
        return {
          _id: newId(),
          createdAt: now(),
          actorId: userId,
          byCopilot,
          action,
          target,
          ...(centreId === undefined ? {} : { centreId }),
          ...(guestVisit === undefined ? {} : { guestVisit }),
          ...(before ? { before } : {}),
          ...(after ? { after } : {}),
        };
      });
      await log.insertMany(docs, options);
    },
  };
}
