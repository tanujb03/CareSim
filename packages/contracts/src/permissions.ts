import type { RouteId } from './routes.ts';
import type { Role } from './shapes/account.ts';

type Row = {
  readonly action: string;
  /** What each role may do, in the words of the design. A role that is not named may not. */
  readonly who: Readonly<Partial<Record<Role, string>>>;
} & (
  | { /** Each of these routes serves the whole row. */ readonly routes: readonly RouteId[] }
  | {
      /** These routes serve the row together: one for some roles, one for others. */ readonly together: readonly RouteId[];
    }
);

/**
 * The table of SDD 17.2, as data. Y = yes, O = own only, B = own batches, C = with the trainee's consent,
 * T = time-limited, chosen items only. What a role may call comes from the route list (access.ts); this table
 * is what a test holds that list against. The narrower words, such as "own only", are each service's work.
 */
export const PERMISSIONS: readonly Row[] = [
  {
    action: 'Practise',
    who: { trainee: 'Y', trainer: 'Preview', reviewer: 'Preview' },
    routes: ['attempts.start', 'attempts.turn', 'attempts.finish'],
  },
  {
    action: 'See transcript',
    who: { trainee: 'O', trainer: 'B', reviewer: 'O, previews', assessor: 'T' },
    together: ['attempts.transcript', 'review.get'],
  },
  {
    action: 'See feedback',
    who: { trainee: 'O', trainer: 'B', reviewer: 'O, previews', assessor: 'T' },
    together: ['debrief.get', 'review.get'],
  },
  {
    action: 'See trainer-approved strengths',
    who: { trainee: 'O', trainer: 'B', manager: 'Y', assessor: 'T', supervisor: 'C' },
    routes: ['strengths.get'],
  },
  {
    action: 'Create and edit scenarios',
    who: { trainer: 'Y' },
    routes: ['scenarios.create', 'versions.create', 'versions.save'],
  },
  { action: 'Write centre goals', who: { trainer: 'Y', manager: 'Y' }, routes: ['goals.create', 'goals.update'] },
  { action: 'Approve a scenario', who: { reviewer: 'Y, not own' }, routes: ['versions.decide'] },
  { action: 'Publish', who: { trainer: 'Y, after approval' }, routes: ['versions.publish'] },
  { action: 'Suspend', who: { trainer: 'O', reviewer: 'Y', manager: 'Y' }, routes: ['versions.suspend'] },
  { action: 'Restore after suspension', who: { reviewer: 'Y' }, routes: ['versions.restore'] },
  { action: 'Retire', who: { trainer: 'O', manager: 'Y' }, routes: ['versions.retire'] },
  {
    action: 'Assign',
    who: { trainer: 'B' },
    routes: ['assignments.create', 'assignments.update', 'assignments.open', 'assignments.close', 'assignments.reopen'],
  },
  {
    action: 'Override a judgement, mark as reviewed',
    who: { trainer: 'B' },
    routes: ['review.override', 'review.complete', 'review.completeGroup'],
  },
  { action: 'See integrity signals', who: { trainee: 'O', trainer: 'B', assessor: 'T' }, routes: ['signals.get'] },
  { action: 'See start photo', who: { trainee: 'O', trainer: 'B' }, routes: ['photos.get'] },
  {
    action: 'Manage people and batches',
    who: { manager: 'Y' },
    routes: [
      'people.invite',
      'people.rename',
      'people.setRoles',
      'people.remove',
      'batches.create',
      'batches.update',
      'batches.archive',
    ],
  },
  { action: "Reset a trainee's PIN", who: { trainer: 'B', manager: 'Y' }, routes: ['people.resetSecret'] },
  { action: 'Export records', who: { trainer: 'B', manager: 'Y, without transcripts' }, routes: ['export.records'] },
  {
    action: 'Export own data',
    who: { trainee: 'Y', trainer: 'Y', reviewer: 'Y', manager: 'Y', assessor: 'Y', supervisor: 'Y', operator: 'Y' },
    routes: ['me.export'],
  },
  { action: 'Share strengths with a care supervisor', who: { trainee: 'O' }, routes: ['me.share'] },
  {
    action: 'Choose what an assessor sees, and until when',
    who: { manager: 'Y' },
    routes: ['grants.create', 'grants.end'],
  },
  {
    action: 'Delete own account',
    who: { trainee: 'Y', trainer: 'Y', reviewer: 'Y', manager: 'Y', assessor: 'Y', supervisor: 'Y', operator: 'Y' },
    routes: ['me.delete'],
  },
  { action: 'See the audit log', who: { manager: 'Y' }, routes: ['audit.list'] },
  { action: 'See override patterns', who: { trainer: 'O', manager: 'Y' }, routes: ['review.patterns'] },
  { action: 'Request refresher practice', who: { supervisor: 'C' }, routes: ['refreshers.request'] },
  { action: 'Add centres, course versions', who: { operator: 'Y' }, routes: ['centres.create', 'frameworks.create'] },
];
