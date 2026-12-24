import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { At, count, Day, Id, Language, line, listOf, paging, Ref } from './common.ts';

export const SpeechToText = z.strictObject({
  language: Language,
  use: z.enum(['practice', 'copilot']),
  attemptId: Id.optional(),
});
export const SpokenText = z.strictObject({ text: line, unsure: z.array(line), noise: z.enum(['ok', 'high']) });

export const Notification = z.strictObject({
  id: Id,
  kind: line,
  text: line,
  /** Such as whose visit it is, in the reader's language. */
  about: line.optional(),
  link: z.string().startsWith('/'),
  at: At,
  read: z.boolean(),
});
export type Notification = z.infer<typeof Notification>;
export const ListNotifications = z.strictObject({ ...paging, unread: z.stringbool().optional() });
export const ReadNotifications = z.union([
  z.strictObject({ ids: z.array(Id).min(1).max(LIMITS.pageMax) }),
  z.strictObject({ all: z.literal(true) }),
]);
export const StillUnread = z.strictObject({ unread: count });

const change = z.record(z.string(), z.json());
/** Never conversation text. */
export const AuditEntry = z.strictObject({
  id: Id,
  at: At,
  actor: Ref,
  byCopilot: z.boolean(),
  action: line,
  target: z.strictObject({ kind: line, id: z.string() }),
  before: change.optional(),
  after: change.optional(),
});
export type AuditEntry = z.infer<typeof AuditEntry>;
export const ListAudit = z.strictObject({
  ...paging,
  actorId: Id.optional(),
  action: line.optional(),
  from: Day.optional(),
  to: Day.optional(),
});
export const AskUsage = z.strictObject({ day: Day.optional() });
export const Usage = listOf(z.strictObject({ service: line, used: count, limit: count }));
export const Ok = z.strictObject({ ok: z.literal(true) });
