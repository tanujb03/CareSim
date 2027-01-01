import { readFileSync } from 'node:fs';
import { CentreRole, dayInIndia, Language } from '@caresim/contracts';
import type { Db } from 'mongodb';
import { z } from 'zod';
import { now } from '../clock.ts';
import { nameKey } from '../modules/centres/names.ts';
import { addCourse } from './course.ts';

const lastSeenDaysAgo = z.int().min(0).optional();
const Demo = z.strictObject({
  about: z.string(),
  centre: z.strictObject({
    name: z.string(),
    code: z.string(),
    languages: z.array(Language),
    keepMonths: z.int(),
    trainersPublishDirectly: z.boolean(),
    independentLimit: z.int(),
  }),
  course: z.strictObject({ code: z.string(), version: z.string() }),
  staff: z.array(
    z.strictObject({
      name: z.string(),
      email: z.email(),
      roles: z.array(CentreRole),
      invited: z.literal(true).optional(),
      lastSeenDaysAgo,
    }),
  ),
  batches: z.array(z.strictObject({ name: z.string(), trainers: z.array(z.email()) })),
  trainees: z.array(
    z.strictObject({ number: z.int(), name: z.string(), batch: z.string().optional(), lastSeenDaysAgo }),
  ),
});
export type Demo = z.infer<typeof Demo>;
export const readDemo = (name: string): Demo =>
  Demo.parse(JSON.parse(readFileSync(new URL(`../../../../content/demo/${name}.json`, import.meta.url), 'utf8')));

const CENTRES = ['shakti', 'second-centre'];
/** Everybody can read these here, so they are used on this computer only. */
export const KNOWN_HERE = { pin: '482915', password: 'only-on-this-computer' };

const loginOf = (code: string, number: number) => `${code}-${String(number).padStart(4, '0')}`;
/** Everybody whom addDemo() puts in the database: the test accounts. */
export const demoLogins = (): string[] =>
  CENTRES.map(readDemo).flatMap(({ centre, staff, trainees }) => [
    ...staff.map(({ email }) => email),
    ...trainees.map(({ number }) => loginOf(centre.code, number)),
  ]);

const DAY = 86_400_000;
const KINDS = { centre: 0, user: 1, membership: 2, batch: 3, scenario: 4, version: 5 } as const;
/** The same ID at every run, in the form of all others (UUID version 7). */
export const idOf = (centre: number, kind: keyof typeof KINDS, n = 0) =>
  `0193f2a0-${String(centre).padStart(4, '0')}-7${String(KINDS[kind]).padStart(3, '0')}-8000-${String(n).padStart(12, '0')}`;

export type Doc = { _id: string; [field: string]: unknown };
/** What is saved of the secrets. Whether anybody knows them is for the caller to decide. */
export type DemoHashes = { readonly pin: string; readonly password: string };

/** Without `hashes`, nobody can sign in as any of them. */
export function docsOf(
  { centre, staff, batches, trainees }: Demo,
  at: number,
  courseId: string,
  hashes: DemoHashes | undefined,
) {
  const centreId = idOf(at, 'centre');
  const manager = idOf(at, 'user', 1);
  const stamp = { rev: 0, changedBy: manager, changedAt: new Date('2026-12-03T06:00:00.000Z') };
  const everyone = [
    ...staff.map((one, i) => ({ ...one, n: i + 1, login: one.email, hash: hashes?.password })),
    ...trainees.map((one) => ({
      ...{ ...one, n: 1000 + one.number, login: loginOf(centre.code, one.number) },
      ...{ roles: ['trainee' as const], invited: undefined, hash: hashes?.pin },
    })),
  ];
  const userOf = (login: string) => {
    const found = everyone.find((one) => one.login === login);
    if (!found) throw new Error(`The demo data names someone who is not in it: ${login}`);
    return idOf(at, 'user', found.n);
  };
  const lost = trainees.find(({ batch }) => batch && !batches.some(({ name }) => name === batch));
  if (lost) throw new Error(`The demo data names a batch that is not in it: ${lost.batch}`);
  return {
    centres: [{ _id: centreId, ...centre, ...stamp, lastNumber: Math.max(...trainees.map(({ number }) => number)) }],
    users: everyone.map(({ n, login, name, invited, hash }) => ({
      ...{ _id: idOf(at, 'user', n), login, name },
      ...(invited || hash === undefined ? {} : { secretHash: hash, adultConfirmedAt: stamp.changedAt }),
    })),
    memberships: everyone.map(({ n, login, name, roles, invited, lastSeenDaysAgo: ago }) => ({
      ...{ _id: idOf(at, 'membership', n), centreId, userId: idOf(at, 'user', n), login, name, nameKey: nameKey(name) },
      ...{ roles, status: invited ? 'invited' : 'active', ...stamp },
      ...(ago === undefined ? {} : { lastSeenOn: dayInIndia(new Date(now().getTime() - ago * DAY)) }),
    })),
    batches: batches.map(({ name, trainers }, i) => ({
      ...{ _id: idOf(at, 'batch', i + 1), centreId, name, status: 'active', frameworkId: courseId, ...stamp },
      trainerIds: trainers.map(userOf),
      memberIds: trainees.filter(({ batch }) => batch === name).map(({ number }) => idOf(at, 'user', 1000 + number)),
    })),
  } satisfies Record<string, Doc[]>;
}

/**
 * Puts the demo centre and the second one in the database. Only what is missing is added, so running it again
 * changes nothing, and never undoes what somebody did since. Gives how many documents are new.
 */
export async function addDemo(db: Db, hashes: DemoHashes): Promise<number> {
  let added = await addCourse(db);
  for (const [i, name] of CENTRES.entries()) {
    const demo = readDemo(name);
    // It may have been there already, under another ID.
    const courseId = (await db.collection<Doc>('frameworks').findOne(demo.course))?._id;
    if (courseId === undefined) throw new Error('The demo data names a course that is not in content/frameworks');
    for (const [collection, docs] of Object.entries(docsOf(demo, i + 1, courseId, hashes))) {
      const writes = (docs as Doc[]).map(({ _id, ...doc }) => {
        // Someone who was removed and came back has another ID in the centre.
        const { userId, centreId, ...rest } = doc;
        const one = collection === 'memberships' ? { userId, centreId } : { _id };
        const more = collection === 'memberships' ? { _id, ...rest } : doc;
        return { updateOne: { filter: one as { _id: string }, update: { $setOnInsert: more }, upsert: true } };
      });
      added += (await db.collection<Doc>(collection).bulkWrite(writes)).upsertedCount;
    }
  }
  return added;
}
