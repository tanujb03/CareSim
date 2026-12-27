import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { CameraLevel, count, Day, Id, languages, line, listOf, paging, Ref, rev, versionNumber } from './common.ts';

const tries = z.int().min(1).max(LIMITS.tries);

export const AssignmentSettings = z.strictObject({
  batchId: Id,
  /** Left out: everyone in the batch. */
  recipientIds: z.array(Id).min(1).max(LIMITS.recipients).optional(),
  mode: z.enum(['guided', 'independent']),
  languages,
  inputs: z.enum(['text', 'voice', 'both']),
  due: Day,
  /** Left out: any number of tries. */
  limit: tries.optional(),
  camera: CameraLevel,
  supervised: z.boolean(),
  hints: z.boolean(),
  exceptions: z
    .array(z.strictObject({ traineeId: Id, due: Day.optional(), limit: tries.optional() }))
    .max(LIMITS.recipients)
    .optional(),
});
export type AssignmentSettings = z.infer<typeof AssignmentSettings>;

export const AssignmentStatus = z.enum(['draft', 'open', 'closed']);
export const TraineeProgress = z.enum(['not_started', 'open', 'done', 'late', 'reviewed']);

export const Assignment = AssignmentSettings.extend({
  id: Id,
  rev,
  status: AssignmentStatus,
  title: line,
  version: versionNumber,
  /** For a trainer or manager only: whose versions say which languages are ready. */
  scenarioId: Id.optional(),
  // For a trainee, before they start:
  briefing: line.optional(),
  contentNote: line.optional(),
  attemptsLeft: count.optional(),
  myStatus: TraineeProgress.optional(),
  /** What will be recorded, in words. */
  recorded: z.array(line).optional(),
});
export type Assignment = z.infer<typeof Assignment>;

export const ListAssignments = z.strictObject({
  ...paging,
  status: AssignmentStatus.optional(),
  batchId: Id.optional(),
});
export const CreateAssignment = AssignmentSettings.extend({ id: Id, scenarioId: Id, version: versionNumber });
/** null takes the limit away, or gives the assignment to everyone again. */
export const UpdateAssignment = AssignmentSettings.partial().extend({
  rev,
  limit: tries.nullable().optional(),
  recipientIds: AssignmentSettings.shape.recipientIds.unwrap().nullable().optional(),
});
export const ReopenAssignment = z.strictObject({ due: Day });
export const AssignmentProgress = listOf(
  z.strictObject({ trainee: Ref, status: TraineeProgress, attemptIds: z.array(Id) }),
);
/** 6 digits, shown as "482 915". Spaces are ignored. */
export const ClassCode = z
  .string()
  .transform((typed) => typed.replace(/\s/g, ''))
  .pipe(z.string().regex(/^\d{6}$/));
export const NewClassCode = z.strictObject({ code: ClassCode });
