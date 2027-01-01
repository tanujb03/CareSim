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

/** With an "@", as every login of staff, but no email that anybody could have. So no centre can ever invite it. */
const HERE = '@demo';
const loginHere = (email: string) => email.replace(/@.*/, HERE);
/** What a page may show of a login. Those of the demo get the ending that is kept free for addresses nobody has. */
export const emailOf = (login: string): string => (login.endsWith(HERE) ? `${login}.invalid` : login);
function guestDemo(): Demo {
  const demo = readDemo('shakti');
  return {
    ...demo,
    centre: { ...demo.centre, code: CODE },
    staff: demo.staff.map((one) => ({ ...one, email: loginHere(one.email) })),
    batches: demo.batches.map((one) => ({ ...one, trainers: one.trainers.map(loginHere) })),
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

/** A scenario of the folder "content". Its goals are a centre's own, so in each demo centre they have IDs of that one. */
export function guestScenario(name: string, at = AT): { content: ScenarioContent; goals: Pick<Goal, 'id' | 'text'>[] } {
  const file = readFileSync(new URL(`../../../../content/scenarios/${name}.json`, import.meta.url), 'utf8');
  const { content, goals } = JSON.parse(file.replaceAll('0193f2a0-0000-7010-', `0193f2a0-000${at}-7010-`));
  return { content: ScenarioContent.parse(content), goals };
}

/** A scenario with one version, by the trainer of the demo, as the database holds it. */
export function scenarioDocs(
  content: ScenarioContent,
  ids: { readonly scenarioId: string; readonly versionId: string },
  { n, at }: { readonly n: number; readonly at: Date },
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
      ...{ criterionIds: content.criteria.map(({ id }) => id), versions: [{ n, status, updated: at }] },
      ...{ wasCritical: safetyCritical, lastNumber: n },
    },
    version: {
      ...{ _id: ids.versionId, ...stamp, scenarioId: ids.scenarioId, n, content },
      ...{ languages: words.map(([language]) => ({ language, approved: status === 'published' })) },
      ...{ writerIds: [authorId], decisions: [], findingsAre: 'full', ...more },
    },
  };
}

const OPEN_HERE = ['bath', 'tablet'];
const MADE = new Date('2026-12-20T06:00:00.000Z');
const openId = (name: string) => idOf(AT, 'scenario', OPEN_HERE.indexOf(name) + 1);
/** Mr. Joshi, whom guests visit. */
export const GUEST_SCENARIO = { scenarioId: openId('bath') };
/** Its newest version, which is the one of the folder "content". */
export async function guestVersion(db: Db): Promise<Pick<VersionDoc, '_id' | 'n'>> {
  const found = await db.collection<VersionDoc>('scenarioVersions').findOne(GUEST_SCENARIO, { sort: { n: -1 } });
  if (!found) throw new Error('The demo centre is not there');
  return found;
}

/** What is published never changes (INV-04). So when a file of "content" is another one, it is a new version. */
async function openScenario(db: Db, name: string) {
  const { content, goals } = guestScenario(name);
  const [versions, scenarioId] = [db.collection<VersionDoc>('scenarioVersions'), openId(name)];
  const before = await versions.find({ scenarioId }).sort({ n: 1 }).toArray();
  const last = before.at(-1);
  const now = fingerprint(content);
  const n = last?.fingerprint === now ? last.n : (last?.n ?? 0) + 1;
  const versionId = idOf(AT, 'version', OPEN_HERE.indexOf(name) * 1000 + n);
  const open = { status: 'published' as const, findings: [], fingerprint: now };
  const { scenario, version } = scenarioDocs(content, { scenarioId, versionId }, { n, at: MADE }, open);
  if (last?.n !== n) await versions.updateOne({ _id: versionId }, { $setOnInsert: version }, { upsert: true });
  const older = before.filter((one) => one.n !== n);
  const listed = older.map((one) => ({ n: one.n, status: one.status, updated: one.changedAt }));
  return { goals, scenario: { ...scenario, versions: [...listed, ...scenario.versions] } };
}

/** Puts the centre in the database as it should be, at each start. Nobody but the server ever writes in it. */
export async function addGuestCentre(db: Db): Promise<void> {
  await addCourse(db);
  const demo = guestDemo();
  const course = await db.collection<Doc>('frameworks').findOne(demo.course);
  if (!course) throw new Error('The demo data names a course that is not in content/frameworks');
  const { users, ...ofCentre } = docsOf(demo, AT, course._id, undefined);
  const all: Record<string, Doc[]> = { ...ofCentre, users: users.map((user) => ({ ...user, madeUp: true })) };
  const scenarios = await Promise.all(OPEN_HERE.map((name) => openScenario(db, name)));
  const stamp = { centreId, rev: 0, changedBy: PEOPLE.trainer.userId, changedAt: MADE };
  all.scenarios = scenarios.map(({ scenario }) => scenario);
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
export async function forgetGuest(db: Db, guestVisit: unknown, jobId: string, session: ClientSession): Promise<void> {
  // Without this, a mistake would delete what has no guest: everything.
  if (typeof guestVisit !== 'string' || guestVisit === '') throw new Error('Which guest?');
  for (const name of Object.keys(RULES)) await db.collection(name).deleteMany({ guestVisit }, { session });
  await system(db, 'jobs').deleteMany({ $or: [{ 'by.guestVisit': guestVisit }, { _id: jobId }] }, { session });
  await system(db, 'sessions').deleteOne({ _id: guestVisit }, { session });
}
