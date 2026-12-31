import { readFileSync } from 'node:fs';
import { type Goal, ScenarioContent } from '@caresim/contracts';
import type { ClientSession, Db } from 'mongodb';
import type { Session } from '../http/session.ts';
import {
  type GuestRole,
  RULES,
  type ScenarioDoc,
  type ScopedDocs,
  type ScopedName,
  type VersionDoc,
} from './collections.ts';
import { addCourse } from './course.ts';
import { type Demo, type Doc, docsOf, idOf, readDemo } from './demo.ts';
import { fingerprint, system } from './repository.ts';

// The centre that guests look around in (SDD 17.1): the people of the demo centre once more, under a code of its own.
// None of them has a secret, so nobody can ever sign in there, and all guests find it as it was made.

const AT = 9;
const CODE = 'DEMO';
const centreId = idOf(AT, 'centre');

const emailHere = (email: string) => email.replace('@', '@demo.');
function guestDemo(): Demo {
  const demo = readDemo('shakti');
  return {
    ...demo,
    centre: { ...demo.centre, code: CODE },
    staff: demo.staff.map((one) => ({ ...one, email: emailHere(one.email) })),
    batches: demo.batches.map((one) => ({ ...one, trainers: one.trainers.map(emailHere) })),
  };
}

const person = (n: number) => ({ userId: idOf(AT, 'user', n), membershipId: idOf(AT, 'membership', n) });
export const guestTrainee = (number: number) => person(1000 + number).userId;
/** Asha, Kavita, Neha and Sameer. A test compares them with the demo data. */
const PEOPLE: Readonly<Record<GuestRole, ReturnType<typeof person>>> = {
  manager: person(1),
  trainer: person(2),
  reviewer: person(3),
  trainee: person(1417),
};
export const guestPerson = (role: GuestRole) => PEOPLE[role];

export function guestBatch(name: string): string {
  const at = readDemo('shakti').batches.findIndex((batch) => batch.name === name);
  if (at < 0) throw new Error(`The demo data has no batch with this name: ${name}`);
  return idOf(AT, 'batch', at + 1);
}

/** A scenario of the folder "content". Its goals are a centre's own, so here they have IDs of this centre. */
export function guestScenario(name: string): { content: ScenarioContent; goals: Pick<Goal, 'id' | 'text'>[] } {
  const file = readFileSync(new URL(`../../../../content/scenarios/${name}.json`, import.meta.url), 'utf8');
  const { content, goals } = JSON.parse(file.replaceAll('0193f2a0-0000-7010-', `0193f2a0-000${AT}-7010-`));
  return { content: ScenarioContent.parse(content), goals };
}

/** A scenario with one version, by the trainer of the demo, as the database holds it. */
export function scenarioDocs(
  content: ScenarioContent,
  ids: { readonly scenarioId: string; readonly versionId: string },
  at: Date,
  more: Pick<VersionDoc, 'status' | 'findings'> & Partial<VersionDoc>,
): { scenario: ScenarioDoc; version: VersionDoc } {
  const { userId: authorId } = PEOPLE.trainer;
  const { safetyCritical } = content.meta;
  const { status } = more;
  const words = Object.entries(content.text);
  const stamp = { centreId, authorId, rev: 0, changedBy: authorId, changedAt: at };
  const title = Object.fromEntries(words.map(([language, { title }]) => [language, title]));
  return {
    scenario: {
      ...{ _id: ids.scenarioId, ...stamp, title: { ...title, en: title.en ?? '' }, status, safetyCritical },
      ...{ criterionIds: content.criteria.map(({ id }) => id), versions: [{ n: 1, status, updated: at }] },
      ...{ wasCritical: safetyCritical, lastNumber: 1 },
    },
    version: {
      ...{ _id: ids.versionId, ...stamp, scenarioId: ids.scenarioId, n: 1, content },
      ...{ languages: words.map(([language]) => ({ language, approved: status === 'published' })) },
      ...{ writerIds: [authorId], decisions: [], findingsAre: 'full', ...more },
    },
  };
}

const OPEN_HERE = ['bath', 'tablet'];
const MADE = new Date('2026-12-20T06:00:00.000Z');
const openIds = (name: string) => {
  const n = OPEN_HERE.indexOf(name) + 1;
  return { scenarioId: idOf(AT, 'scenario', n), versionId: idOf(AT, 'version', n) };
};
/** Mr. Joshi, whom guests visit. */
export const GUEST_SCENARIO = openIds('bath');

/** Puts the centre in the database as it should be, at each start. Nobody but the server ever writes in it. */
export async function addGuestCentre(db: Db): Promise<void> {
  await addCourse(db);
  const demo = guestDemo();
  const course = await db.collection<Doc>('frameworks').findOne(demo.course);
  if (!course) throw new Error('The demo data names a course that is not in content/frameworks');
  const { users, ...ofCentre } = docsOf(demo, AT, course._id, undefined);
  const all: Record<string, Doc[]> = { ...ofCentre, users: users.map((user) => ({ ...user, madeUp: true })) };
  const scenarios = OPEN_HERE.map((name) => {
    const { content, goals } = guestScenario(name);
    const open = { status: 'published' as const, findings: [], fingerprint: fingerprint(content) };
    return { goals, ...scenarioDocs(content, openIds(name), MADE, open) };
  });
  const stamp = { centreId, rev: 0, changedBy: PEOPLE.trainer.userId, changedAt: MADE };
  all.scenarios = scenarios.map(({ scenario }) => scenario);
  all.scenarioVersions = scenarios.map(({ version }) => version);
  all.goals = scenarios.flatMap(({ goals }) =>
    goals.map(({ id, text }) => ({ _id: id, ...stamp, text, criterionIds: [], active: true })),
  );
  for (const [name, docs] of Object.entries(all)) {
    const writes = docs.map((doc) => ({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } }));
    await db.collection<Doc>(name).bulkWrite(writes);
  }
}

type Made<N extends ScopedName> = Omit<ScopedDocs[N], 'centreId' | 'guestVisit'>;
export type GuestThings = { readonly [N in ScopedName]?: readonly Made<N>[] };
/**
 * Saves what was made for one guest. Like the audit log, it cannot go through repository.ts: there, everybody saves only
 * what is their own. The centre and the visit are set here, so nothing gets in without them (INV-22).
 */
export async function saveForGuest(
  db: Db,
  { guestVisit }: Session,
  things: GuestThings,
  session: ClientSession,
): Promise<void> {
  if (guestVisit === undefined) throw new Error('These things are only for a guest');
  for (const [name, docs] of Object.entries(things))
    if (docs.length > 0)
      await db.collection<Doc>(name).insertMany(
        docs.map((doc) => ({ ...doc, centreId, guestVisit })),
        { session },
      );
}

/** Deletes everything that one guest has made (SDD 16.3), in every collection that can hold any of it. */
export async function forgetGuest(db: Db, guestVisit: unknown, session: ClientSession): Promise<void> {
  // Without this, a mistake would delete what has no guest: everything.
  if (typeof guestVisit !== 'string' || guestVisit === '') throw new Error('Which guest?');
  for (const name of Object.keys(RULES)) await db.collection(name).deleteMany({ guestVisit }, { session });
  await system(db, 'jobs').deleteMany({ 'by.guestVisit': guestVisit }, { session });
  await system(db, 'sessions').deleteOne({ _id: guestVisit }, { session });
}
