import type { RouteId } from '@caresim/contracts';
import type { ClientSession, Db } from 'mongodb';
import { now } from '../clock.ts';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import type { AuditDoc } from './collections.ts';

type Value = string | number | boolean | null | readonly string[];
export type AuditEntry = {
  readonly target: { readonly kind: string; readonly id: string };
  /** Only the fields that changed. Never conversation text (API 3). */
  readonly before?: Readonly<Record<string, Value>>;
  readonly after?: Readonly<Record<string, Value>>;
};
export type Audit = {
  record(
    by: Pick<Session, 'userId' | 'centreId' | 'guestVisit'>,
    what: AuditEntry & { readonly action: RouteId; readonly byCopilot: boolean },
    options?: { readonly session?: ClientSession },
  ): Promise<void>;
};

const NEVER = ['secret', 'pin', 'password', 'code', 'token', 'heard', 'reply', 'quote'];

/**
 * The audit log is only added to. Reading it goes through repository.ts, limited to the centre. Writing does not,
 * because an operator belongs to no centre and is still recorded.
 */
export function createAudit(db: Db): Audit {
  const log = db.collection<Omit<AuditDoc, 'centreId'> & { centreId?: string }>('audit');
  return {
    async record({ userId, centreId, guestVisit }, { action, byCopilot, target, before, after }, options = {}) {
      const field = NEVER.find((name) => name in (before ?? {}) || name in (after ?? {}));
      if (field) throw new Error(`"${field}" may not be in the audit log`);
      await log.insertOne(
        {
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
        },
        options,
      );
    },
  };
}
