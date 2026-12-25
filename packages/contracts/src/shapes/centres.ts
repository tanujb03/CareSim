import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { CentreRole, Email, LoginId, OneTimeCode } from './account.ts';
import { At, count, Day, Id, languages, line, paging, Ref, rev, search, words } from './common.ts';

const name = words(LIMITS.name);
const link = z.url();

export const Centre = z.strictObject({
  id: Id,
  rev,
  name,
  code: z.string().regex(/^[A-Z]{3,12}$/),
  languages,
  keepMonths: z.int().min(LIMITS.keepMonthsMin).max(LIMITS.keepMonthsMax),
  trainersPublishDirectly: z.boolean(),
  independentLimit: z.int().min(1).max(LIMITS.tries),
});
export type Centre = z.infer<typeof Centre>;

export const CreateCentre = Centre.pick({ id: true, name: true, code: true, languages: true }).extend({ email: Email });
export const NewCentre = z.strictObject({ centre: Centre, link });
export const ManagerLink = z.strictObject({ email: Email });
export const NewLink = z.strictObject({ link });
/** The code stays: people's sign-in IDs start with it. */
export const UpdateCentre = Centre.omit({ id: true, code: true }).partial().required({ rev: true });

export const PersonStatus = z.enum(['invited', 'active', 'removed']);
const roles = z.array(CentreRole).min(1);
export const Person = z
  .strictObject({
    id: Id,
    rev,
    name,
    login: LoginId.optional(),
    email: Email.optional(),
    roles,
    batches: z.array(Ref),
    status: PersonStatus,
    lastSeen: Day.optional(),
  })
  .refine((p) => p.login !== undefined || p.email !== undefined, { error: 'A login or an email' });
export type Person = z.infer<typeof Person>;

export const ListPeople = z.strictObject({
  ...paging,
  q: search,
  role: CentreRole.optional(),
  batchId: Id.optional(),
  status: PersonStatus.optional(),
});
const Invited = z
  .strictObject({ id: Id, name, roles, email: Email.optional(), batchId: Id.optional() })
  .refine((p) => p.email !== undefined || p.roles.every((r) => r === 'trainee'), {
    error: 'Staff need an email',
    path: ['email'],
  });
export const InvitePeople = z.strictObject({ people: z.array(Invited).min(1).max(LIMITS.invite) });
/** Codes and links are shown once. A repeat of the same request returns the people without them. */
export const InvitedPeople = z.strictObject({
  people: z.array(z.strictObject({ person: Person, code: OneTimeCode.optional(), link: link.optional() })),
});
export const SetRoles = z.strictObject({ rev, roles });
export const RenamePerson = z.strictObject({ rev, name });
export const RemovePerson = z.strictObject({ handOverTo: Id.optional() });
export const NewCode = z.strictObject({ code: OneTimeCode });

export const BatchStatus = z.enum(['active', 'archived']);
export const Batch = z.strictObject({
  id: Id,
  rev,
  name,
  framework: z.strictObject({ id: Id, code: line, version: line }),
  trainers: z.array(Ref),
  memberCount: count,
  status: BatchStatus,
});
export type Batch = z.infer<typeof Batch>;
export const BatchWithPeople = Batch.extend({ members: z.array(Ref) });
export type BatchWithPeople = z.infer<typeof BatchWithPeople>;
export const ListBatches = z.strictObject({ ...paging, status: BatchStatus.optional() });
export const CreateBatch = z.strictObject({
  id: Id,
  name,
  frameworkId: Id,
  trainerIds: z.array(Id).max(LIMITS.batchTrainers),
  memberIds: z.array(Id).max(LIMITS.batchMembers),
});
export const UpdateBatch = CreateBatch.omit({ id: true }).partial().extend({ rev });
export const CreateGrant = z.strictObject({
  id: Id,
  assessorId: Id,
  attemptIds: z.array(Id).min(1).max(LIMITS.grantAttempts),
  until: At,
});
